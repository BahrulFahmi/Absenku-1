// Mengurai link pendek Google Maps (maps.app.goo.gl / goo.gl/maps) menjadi URL lengkap,
// karena browser tidak bisa mengikuti redirect lintas domain. Hanya untuk pengguna yang login.
// Hanya host Google yang diikuti (bukan proxy umum). Respons: { url } URL akhir.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const SHORT = new Set(['maps.app.goo.gl', 'goo.gl', 'g.co']);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Metode tidak didukung.' }, 405);
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } }, auth: { persistSession: false },
  });
  const { data: who } = await caller.auth.getUser();
  if (!who?.user) return json({ error: 'Sesi berakhir. Silakan login kembali.' }, 401);
  let url: URL;
  try { url = new URL(String((await req.json()).url || '')); } catch { return json({ error: 'Link tidak valid.' }, 400); }
  if (url.protocol !== 'https:' || !SHORT.has(url.hostname)) return json({ error: 'Hanya link pendek Google Maps yang perlu diurai.' }, 400);

  for (let hop = 0; hop < 5 && SHORT.has(url.hostname); hop++) {
    let res: Response;
    try {
      res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'Mozilla/5.0 (AbsenKu link resolver)' } });
    } catch { return json({ error: 'Link tidak dapat dibuka. Coba lagi.' }, 502); }
    const loc = res.headers.get('location');
    await res.body?.cancel();
    if (!loc) return json({ error: 'Link Google Maps tidak dikenali atau sudah tidak berlaku.' }, 404);
    url = new URL(loc, url);
    if (url.protocol !== 'https:') return json({ error: 'Link tidak valid.' }, 400);
  }
  if (!/(^|\.)google\.[a-z.]+$/.test(url.hostname)) return json({ error: 'Link ini tidak mengarah ke Google Maps.' }, 400);
  return json({ url: url.toString() });
});
