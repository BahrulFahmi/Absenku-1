// Server kecil penerus pesan WhatsApp (WhatsApp Business Cloud API dari Meta).
// Aplikasi absensi mengirim POST {to, text, event} ke server ini; server memegang token rahasia.
//
// Menjalankan (Node 18+):
//   WA_TOKEN=xxxx WA_PHONE_ID=1234567890 ALLOW_ORIGIN=https://absen.perusahaan.co.id node server/wa-gateway.mjs
//
// Lalu isi "Alamat server WhatsApp" di menu Admin > WhatsApp, mis. https://wa.perusahaan.co.id/send
// Jalankan di belakang HTTPS (nginx/caddy). Jangan pernah menaruh WA_TOKEN di kode frontend.
//
// Catatan Meta: pesan pertama ke nomor yang belum membalas dalam 24 jam wajib memakai
// "message template" yang sudah disetujui. Untuk itu ganti body di sendText() menjadi type:"template".
import http from 'node:http';

const { WA_TOKEN, WA_PHONE_ID, ALLOW_ORIGIN = '*', PORT = 8787 } = process.env;
if (!WA_TOKEN || !WA_PHONE_ID) {
  console.error('Set WA_TOKEN dan WA_PHONE_ID terlebih dahulu.');
  process.exit(1);
}

async function sendText(to, text) {
  const res = await fetch(`https://graph.facebook.com/v21.0/${WA_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${WA_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }),
  });
  if (!res.ok) throw new Error(`Meta API ${res.status}: ${await res.text()}`);
  return res.json();
}

const cors = {
  'Access-Control-Allow-Origin': ALLOW_ORIGIN,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.method !== 'POST' || !req.url.startsWith('/send')) { res.writeHead(404, cors); return res.end(); }
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > 10000) { res.writeHead(413, cors); return res.end(); } }
  try {
    const { to, text } = JSON.parse(body);
    if (!/^62\d{8,13}$/.test(String(to)) || !text || String(text).length > 4000) throw new Error('Data tidak valid');
    const out = await sendText(String(to), String(text));
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, id: out.messages?.[0]?.id }));
  } catch (e) {
    console.error(e.message);
    res.writeHead(502, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: e.message }));
  }
}).listen(PORT, () => console.log(`WA gateway di http://localhost:${PORT}/send`));
