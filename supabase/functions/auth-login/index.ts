// Login AbsenKu.
// - PIN saja (6 angka, unik per perusahaan): dicari lewat HMAC berkunci, diverifikasi bcrypt.
// - Email + kata sandi: Supabase Auth.
// Batas percobaan gagal: 10 per IP / 10 menit, dan 300 percobaan PIN gagal / 10 menit untuk semua IP
// (melindungi dari tebak-PIN massal). Respons: { session } atau { token_hash } (klien memanggil verifyOtp).
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const WINDOW_MS = 10 * 60000;
const MAX_PER_IP = 10;
const MAX_PIN_GLOBAL = 300;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Metode tidak didukung.' }, 405);

  let body: { identifier?: string; secret?: string; method?: string };
  try { body = await req.json(); } catch { return json({ error: 'Permintaan tidak valid.' }, 400); }
  const method = body.method === 'pin' ? 'pin' : 'password';
  const secret = String(body.secret || '');
  const email = String(body.identifier || '').trim().toLowerCase();
  if (method === 'pin' && !/^\d{6}$/.test(secret)) return json({ error: 'PIN terdiri dari 6 angka.' }, 400);
  if (method === 'password' && (!email || !secret)) return json({ error: 'Email dan kata sandi wajib diisi.' }, 400);

  const ip = (req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown').split(',')[0].trim();
  const ipKey = 'ip:' + ip;
  const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
  const since = new Date(Date.now() - WINDOW_MS).toISOString();

  const { count: ipFails } = await admin.from('login_attempts').select('id', { count: 'exact', head: true })
    .eq('ident', ipKey).eq('ok', false).gte('at', since);
  if ((ipFails ?? 0) >= MAX_PER_IP) return json({ error: 'Terlalu banyak percobaan gagal dari perangkat ini. Coba lagi dalam 10 menit.' }, 429);
  if (method === 'pin') {
    const { count: all } = await admin.from('login_attempts').select('id', { count: 'exact', head: true })
      .like('ident', 'ip:%').eq('ok', false).gte('at', since);
    if ((all ?? 0) >= MAX_PIN_GLOBAL) return json({ error: 'Login PIN sementara dikunci karena banyak percobaan gagal. Coba lagi beberapa menit lagi atau masuk dengan email.' }, 429);
  }

  const log = (ok: boolean) => admin.from('login_attempts').insert({ ident: ipKey, ok });
  const fail = async (msg: string) => { await log(false); return json({ error: msg }, 401); };

  if (method === 'pin') {
    const { data: rows, error } = await admin.rpc('auth_lookup_pin', { pin: secret });
    if (error) return json({ error: 'Layanan login sedang bermasalah.' }, 500);
    const acc = rows?.[0];
    if (!acc) return fail('PIN salah.');
    if (!acc.active) return json({ error: 'Akun Anda nonaktif. Hubungi admin.' }, 403);
    const { data: link, error: le } = await admin.auth.admin.generateLink({ type: 'magiclink', email: acc.email });
    if (le || !link?.properties?.hashed_token) return json({ error: 'Gagal membuat sesi login.' }, 500);
    await log(true);
    return json({ token_hash: link.properties.hashed_token });
  }

  const { data: rows } = await admin.rpc('auth_lookup', { ident: email });
  const acc = rows?.[0];
  if (!acc) return fail('Email atau kata sandi salah.');
  const pub = createClient(URL, ANON, { auth: { persistSession: false } });
  const { data: s, error: se } = await pub.auth.signInWithPassword({ email: acc.email, password: secret });
  if (se || !s.session) return fail('Email atau kata sandi salah.');
  if (!acc.active) return json({ error: 'Akun Anda nonaktif. Hubungi admin.' }, 403);
  await log(true);
  return json({ session: { access_token: s.session.access_token, refresh_token: s.session.refresh_token } });
});
