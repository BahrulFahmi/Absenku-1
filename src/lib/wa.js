// Notifikasi WhatsApp dari nomor perusahaan, lewat Watzap.id atau Fonnte.
//
// Alur: setiap kejadian (absen masuk/pulang, pengajuan baru, keputusan pengajuan) membuat pesan
// dari template lalu memasukkannya ke "kotak keluar" (db.waOutbox).
//   - Jika penyedia sudah dihubungkan (settings.wa.connected), pesan disimpan ke server lalu
//     Edge Function wa-send mengirimnya. Kunci penyedia hanya ada di server, TIDAK PERNAH di browser.
//   - Jika belum, pesan tercatat sebagai "Simulasi" dan admin dapat mengirimnya manual lewat wa.me.
import { store, save } from './store.js';
import { uid } from './utils.js';
import { sb, flush, acceptServer } from './sync.js';

export const WA_EVENTS = [
  ['checkIn', 'Absen masuk', 'Karyawan'],
  ['checkOut', 'Absen pulang', 'Karyawan'],
  ['requestNew', 'Pengajuan baru', 'Atasan / approver'],
  ['requestDecision', 'Keputusan pengajuan', 'Karyawan'],
];

export const WA_TEMPLATES = {
  checkIn: 'Halo {nama}, absen masuk Anda tercatat pukul {jam} di {lokasi} ({jarak}). Status: {status}.\n\n— {perusahaan}',
  checkOut: 'Halo {nama}, absen pulang Anda tercatat pukul {jam} di {lokasi}. Jam kerja hari ini: {durasi}. Terima kasih.\n\n— {perusahaan}',
  requestNew: 'Halo {atasan}, ada pengajuan {jenis} dari {nama} untuk {tanggal}.\nAlasan: {alasan}\n\nMohon ditinjau di aplikasi {aplikasi}.',
  requestDecision: 'Halo {nama}, pengajuan {jenis} Anda untuk {tanggal} {status}.{catatan}\n\n— {perusahaan}',
};

export const WA_VARS = ['nama', 'atasan', 'jam', 'lokasi', 'jarak', 'status', 'durasi', 'jenis', 'tanggal', 'alasan', 'catatan', 'perusahaan', 'aplikasi'];

// 0812-3456-7890 / +62 812... -> 6281234567890
export function normalizePhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return /^62\d{8,13}$/.test(d) ? d : '';
}
export const displayPhone = (n) => (n ? '0' + n.slice(2).replace(/(\d{3})(\d{4})(\d+)/, '$1-$2-$3') : '—');

export function render(tpl, vars) {
  return String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null && vars[k] !== '' ? String(vars[k]) : k === 'catatan' ? '' : m));
}

export function waLink(to, text) {
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

const pending = new WeakMap();
/** Promise hasil kirim sebuah pesan (untuk menunggu di layar uji). */
export const waResult = (msg) => pending.get(msg) || Promise.resolve(msg);

async function deliver(msg) {
  try {
    await flush(); // baris harus sudah ada di server sebelum wa-send membacanya
    const { data, error } = await sb.functions.invoke('wa-send', { body: { action: 'send', id: msg.id } });
    let err = '';
    if (error) { try { err = (await error.context.json())?.error || ''; } catch { /* bukan JSON */ } }
    if (error || !data) Object.assign(msg, { status: 'Gagal', error: err || 'Server WhatsApp tidak dapat dihubungi' });
    else Object.assign(msg, { status: data.status, error: data.error || '', sentAt: data.sentAt || null });
  } catch {
    Object.assign(msg, { status: 'Gagal', error: 'Server WhatsApp tidak dapat dihubungi' });
  }
  acceptServer('waOutbox', msg); // status sudah ditulis server; jangan dikirim ulang dari browser
  save();
  return msg;
}

// Dipanggil dari api.js. Tidak pernah melempar error: notifikasi gagal tidak boleh membatalkan absen.
export function queueWA(event, person, vars) {
  const W = store.db.settings.wa;
  if (!W || !W.enabled || !W.events?.[event]) return null;
  const S = store.db.settings;
  const to = normalizePhone(person?.phone);
  const text = render(W.templates?.[event] || WA_TEMPLATES[event], { perusahaan: S.company || S.appName, aplikasi: S.appName, ...vars });
  const msg = {
    id: uid('wa'), at: new Date().toISOString(), event, to, toName: person?.name || '—', text,
    status: !to ? 'Nomor kosong' : W.connected ? 'Mengirim' : 'Simulasi', error: '',
  };
  store.db.waOutbox = store.db.waOutbox || [];
  store.db.waOutbox.unshift(msg);
  if (store.db.waOutbox.length > 500) store.db.waOutbox.length = 500;
  if (to && W.connected) pending.set(msg, deliver(msg));
  return msg;
}
