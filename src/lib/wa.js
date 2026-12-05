// Notifikasi WhatsApp dari nomor perusahaan.
//
// Alur: setiap kejadian (absen masuk/pulang, pengajuan baru, keputusan pengajuan) membuat pesan
// dari template lalu memasukkannya ke "kotak keluar" (db.waOutbox).
//   - Jika settings.wa.endpoint diisi, pesan dikirim ke endpoint itu (POST JSON {to, text, event}).
//     Endpoint adalah server milik perusahaan yang memegang token WhatsApp Business API
//     (lihat server/wa-gateway.mjs). Token TIDAK PERNAH disimpan di browser.
//   - Jika kosong, pesan tercatat sebagai "Simulasi" dan admin dapat mengirimnya manual lewat wa.me.
import { store, save } from './store.js';
import { uid } from './utils.js';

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

async function deliver(msg, endpoint) {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: msg.to, text: msg.text, event: msg.event }),
    });
    msg.status = res.ok ? 'Terkirim' : 'Gagal';
    msg.error = res.ok ? '' : `HTTP ${res.status}`;
  } catch (e) {
    msg.status = 'Gagal';
    msg.error = 'Server WhatsApp tidak dapat dihubungi';
  }
  save();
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
    status: !to ? 'Nomor kosong' : W.endpoint ? 'Mengirim' : 'Simulasi', error: '',
  };
  store.db.waOutbox = store.db.waOutbox || [];
  store.db.waOutbox.unshift(msg);
  if (store.db.waOutbox.length > 500) store.db.waOutbox.length = 500;
  if (to && W.endpoint) deliver(msg, W.endpoint);
  return msg;
}
