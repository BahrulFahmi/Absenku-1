// Kirim WhatsApp lewat penyedia pihak ketiga: Watzap.id atau Fonnte.
// Kunci dibaca dari server (private.wa_secrets), tidak pernah ada di browser. Butuh pengguna yang login.
// Aksi:
//   send  { id }     -> kirim pesan dari kotak keluar (wa_outbox) milik pemanggil -> { status, error, sentAt }
//   test  { phone }  -> kirim pesan uji (khusus settings.manage)                  -> { ok, error }
//   check { provider?, api_key?, number_key?, phone? } -> periksa kunci tanpa mengirim pesan (khusus settings.manage).
//         Bila kunci dikirim, kunci itu yang diperiksa (sebelum disimpan) -> { ok, error }
// Batas: 60 pesan per pengguna per jam (Super Admin 600), agar akun tidak dipakai untuk spam.
// Watzap (Unofficial/Legacy): POST https://api.watzap.id/v1/<endpoint>, JSON berisi api_key & number_key,
//   sukses bila status "200". Kode galat: 1002 API key, 1003 lisensi/paket, 1004 number key bukan milik API key.
// Fonnte: POST https://api.fonnte.com/<send|validate>, header Authorization: <token>, body form,
//   sukses bila status true; gagal { status:false, reason }.
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const WATZAP = 'https://api.watzap.id/v1';
const FONNTE = 'https://api.fonnte.com';
const LIMIT_USER = 60, LIMIT_ADMIN = 600;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// 0812..., 62812..., +62 812... -> +62812... (format yang dipakai SDK resmi Watzap)
function phoneE164(p: string): string {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return /^62\d{8,13}$/.test(d) ? '+' + d : '';
}

function explain(body: Record<string, unknown> | null, http: number): string {
  const code = String(body?.status ?? '');
  const msg = String(body?.message ?? '');
  if (code === '1002') return 'API key Watzap salah. Periksa lagi di dashboard Watzap.';
  if (code === '1003') return /expired/i.test(msg) ? 'Paket Watzap sudah habis. Perpanjang di dashboard Watzap.' : 'Number key Watzap tidak ditemukan.';
  if (code === '1004') return 'Number key bukan milik API key ini.';
  if (code === '3001') return 'Akses API ditolak Watzap. Periksa paket atau izin API di dashboard Watzap.';
  if (/limit exceeded/i.test(msg)) return 'Batas kirim Watzap tercapai. Coba lagi nanti.';
  if (code === '1005') return 'Nomor WhatsApp perusahaan sedang terputus atau gateway bermasalah. Periksa koneksi nomor di dashboard Watzap.';
  if (code === '1001') return 'Data pesan ditolak Watzap: ' + (msg || 'format tidak valid') + '.';
  if (msg) return 'Watzap: ' + msg;
  return `Watzap tidak merespons dengan benar (HTTP ${http}).`;
}

async function watzap(path: string, body: Record<string, unknown>): Promise<{ ok: boolean; error: string }> {
  let res: Response;
  try {
    res = await fetch(`${WATZAP}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return { ok: false, error: 'Server Watzap tidak dapat dihubungi. Coba lagi.' };
  }
  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  try { data = JSON.parse(text.slice(text.indexOf('{'))); } catch { /* bukan JSON */ }
  const st = data?.status;
  const ok = res.ok && (st === '200' || st === 200 || st === true);
  return ok ? { ok: true, error: '' } : { ok: false, error: explain(data, res.status) };
}

function explainFonnte(reason: string): string {
  if (/token invalid|invalid token/i.test(reason)) return 'Token Fonnte salah. Salin ulang dari menu Device di dashboard Fonnte.';
  if (/disconnect/i.test(reason)) return 'Perangkat Fonnte tidak terhubung. Pindai ulang QR di dashboard Fonnte.';
  if (/belong/i.test(reason)) return 'Token perangkat tidak cocok dengan akun Fonnte.';
  if (/quota/i.test(reason)) return 'Kuota Fonnte habis. Isi ulang paket di dashboard Fonnte.';
  if (/target/i.test(reason)) return 'Nomor tujuan ditolak Fonnte.';
  return reason ? 'Fonnte: ' + reason : 'Fonnte menolak permintaan.';
}

async function fonnte(path: string, token: string, fields: Record<string, string>): Promise<{ ok: boolean; error: string }> {
  let res: Response;
  try {
    res = await fetch(`${FONNTE}/${path}`, {
      method: 'POST',
      headers: { Authorization: token },
      body: new URLSearchParams(fields),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return { ok: false, error: 'Server Fonnte tidak dapat dihubungi. Coba lagi.' };
  }
  let data: Record<string, unknown> | null = null;
  try { data = await res.json(); } catch { /* bukan JSON */ }
  if (data && (data.status === true || data.Status === true)) return { ok: true, error: '' };
  const reason = String(data?.reason ?? data?.detail ?? '');
  return { ok: false, error: data ? explainFonnte(reason) : `Fonnte tidak merespons dengan benar (HTTP ${res.status}).` };
}

type Creds = { provider: string; api_key: string; number_key: string };
const digits = (e164: string) => e164.replace(/^\+/, '');

// Periksa kunci tanpa mengirim pesan.
function checkKeys(c: Creds, phone: string) {
  if (c.provider === 'fonnte') return fonnte('validate', c.api_key, { target: digits(phone), countryCode: '0' });
  return watzap('validate_number', { api_key: c.api_key, number_key: c.number_key, phone_no: phone });
}
function sendText(c: Creds, to: string, text: string) {
  if (c.provider === 'fonnte') return fonnte('send', c.api_key, { target: digits(to), message: text, countryCode: '0' });
  return watzap('send_message', { api_key: c.api_key, number_key: c.number_key, phone_no: to, message: text });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Metode tidak didukung.' }, 405);

  const caller = createClient(URL, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } }, auth: { persistSession: false } });
  const { data: who } = await caller.auth.getUser();
  const uid = who?.user?.id;
  if (!uid) return json({ error: 'Sesi berakhir. Silakan login kembali.' }, 401);
  const isAdmin = (await caller.rpc('has_perm', { p: 'settings.manage' })).data === true;

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: 'Permintaan tidak valid.' }, 400); }
  const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

  const { data: keys } = await admin.rpc('wa_secret_get');
  const key = keys?.[0];
  const creds: Creds | null = key ? { provider: key.provider || 'watzap', api_key: key.api_key, number_key: key.number_key || '' } : null;
  const NOT_LINKED = 'WhatsApp belum dihubungkan. Isi kunci Watzap atau Fonnte.';

  if (b.action === 'check' || b.action === 'test') {
    if (!isAdmin) return json({ error: 'Akses ditolak: hanya Super Admin.' }, 403);
    if (b.action === 'check') {
      // Watzap validate_number / Fonnte validate tidak mengirim pesan; sukses berarti kunci benar.
      const prov = String(b.provider || 'watzap') === 'fonnte' ? 'fonnte' : 'watzap';
      const given = b.api_key && (prov === 'fonnte' || b.number_key)
        ? { provider: prov, api_key: String(b.api_key).trim(), number_key: String(b.number_key || '').trim() } : null;
      const use = given || creds;
      if (!use) return json({ ok: false, error: NOT_LINKED });
      const phone = phoneE164(String(b.phone || '')) || '+6281200000000';
      return json(await checkKeys(use, phone));
    }
    if (!creds) return json({ ok: false, error: NOT_LINKED });
    const to = phoneE164(String(b.phone || ''));
    if (!to) return json({ error: 'Nomor tujuan tidak valid.' }, 400);
    const { data: s } = await admin.from('settings').select('data').eq('id', 1).single();
    const app = s?.data?.appName || 'AbsenKu';
    const text = `Pesan uji dari ${app}. Jika pesan ini sampai, notifikasi WhatsApp sudah tersambung.`;
    return json(await sendText(creds, to, text));
  }

  if (b.action === 'send') {
    const id = String(b.id || '');
    const { data: row } = await admin.from('wa_outbox').select('id, data, created_by').eq('id', id).maybeSingle();
    if (!row || row.created_by !== uid) return json({ error: 'Pesan tidak ditemukan.' }, 404);
    const d = row.data || {};
    if (d.status !== 'Mengirim') return json({ status: d.status, error: d.error || '', sentAt: d.sentAt || null });

    const finish = async (status: string, error: string) => {
      const sentAt = new Date().toISOString();
      await admin.from('wa_outbox').update({ data: { ...d, status, error, sentAt } }).eq('id', id);
      return json({ status, error, sentAt });
    };
    const { data: s } = await admin.from('settings').select('data').eq('id', 1).single();
    if (!s?.data?.wa?.enabled) return finish('Gagal', 'Notifikasi WhatsApp sedang nonaktif.');
    if (!creds) return finish('Gagal', 'WhatsApp belum dihubungkan.');
    const to = phoneE164(String(d.to || ''));
    if (!to) return finish('Nomor kosong', '');

    // Karyawan biasa hanya boleh mengirim ke nomor karyawan yang terdaftar (bukan nomor bebas).
    if (!isAdmin) {
      const { data: staff } = await admin.from('employees').select('phone').is('deleted_at', null).not('phone', 'is', null);
      if (!(staff || []).some((e) => phoneE164(e.phone) === to)) return finish('Gagal', 'Nomor tujuan bukan nomor karyawan.');
    }

    // Hitung dari sentAt (ditulis server ini), bukan kolom at yang diisi klien.
    const since = new Date(Date.now() - 3600000).toISOString();
    const { count } = await admin.from('wa_outbox').select('id', { count: 'exact', head: true })
      .eq('created_by', uid).gte('data->>sentAt', since);
    if ((count ?? 0) >= (isAdmin ? LIMIT_ADMIN : LIMIT_USER)) return finish('Gagal', 'Batas kirim per jam tercapai.');

    const text = String(d.text || '').slice(0, 4000);
    const r = await sendText(creds, to, text);
    return finish(r.ok ? 'Terkirim' : 'Gagal', r.error);
  }

  return json({ error: 'Aksi tidak dikenal.' }, 400);
});
