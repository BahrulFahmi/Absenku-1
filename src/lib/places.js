// Menentukan titik lokasi kantor dari link peta atau nama tempat.
// - Link Google Maps / OpenStreetMap / teks "lat, lng": koordinat dibaca langsung dari teksnya.
// - Link pendek (maps.app.goo.gl): diurai dulu oleh Edge Function maps-resolve.
// - Selain itu: dicari lewat OpenStreetMap Nominatim (maks. 1 pencarian/detik, jadi hanya saat tombol Cari ditekan).
import { sb } from './sync.js';

const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)';
const PATTERNS = [
  new RegExp(`!3d${NUM}!4d${NUM}`), // titik tempat yang dipilih di Google Maps
  new RegExp(`[?&](?:q|query|ll|center|destination|daddr|sll)=${NUM},\\s*${NUM}`),
  new RegExp(`/(?:place|search|dir)/${NUM},\\s*${NUM}`),
  new RegExp(`mlat=${NUM}&mlon=${NUM}`), // OpenStreetMap
  new RegExp(`#map=\\d+/${NUM}/${NUM}`),
  new RegExp(`@${NUM},${NUM}`), // tengah layar peta (paling tidak tepat, dicoba terakhir)
  new RegExp(`^\\s*${NUM}\\s*,\\s*${NUM}\\s*$`), // "lat, lng"
];

const valid = (lat, lng) => isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

function decode(s) {
  let out = s;
  for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(out); if (d === out) break; out = d; } catch { break; } }
  return out;
}

export function coordsFrom(text) {
  const s = decode(String(text || ''));
  for (const re of PATTERNS) {
    const m = s.match(re);
    if (m && valid(+m[1], +m[2])) return { lat: +m[1], lng: +m[2] };
  }
  return null;
}

// Nama tempat dari link Google Maps tanpa koordinat, mis. /maps/place/Nama+Tempat/...
function nameFrom(url) {
  const s = decode(url).replace(/\+/g, ' ');
  return s.match(/\/place\/([^/@?]+)/)?.[1]?.trim() || s.match(/[?&]q=([^&]+)/)?.[1]?.trim() || '';
}

const isUrl = (s) => /^https?:\/\//i.test(s);
const isShort = (s) => /^https:\/\/(maps\.app\.goo\.gl|goo\.gl|g\.co)\//i.test(s);

async function resolveShort(url) {
  const { data, error } = await sb.functions.invoke('maps-resolve', { body: { url } });
  if (error) {
    let msg = 'Link tidak dapat dibuka. Coba salin link lengkap dari Google Maps.';
    try { msg = (await error.context.json()).error || msg; } catch { /* pakai pesan umum */ }
    throw new Error(msg);
  }
  return data.url;
}

async function nominatim(q, country) {
  const p = new URLSearchParams({ q, format: 'jsonv2', limit: '6', 'accept-language': 'id', addressdetails: '0' });
  if (country) p.set('countrycodes', country);
  const res = await fetch('https://nominatim.openstreetmap.org/search?' + p);
  if (!res.ok) throw new Error(res.status === 429 ? 'Terlalu sering mencari. Tunggu sebentar lalu coba lagi.' : 'Pencarian tempat sedang bermasalah. Coba lagi.');
  return (await res.json()).map((r) => {
    const parts = r.display_name.split(', ');
    return { name: r.name || parts[0], detail: parts.slice(1).join(', '), lat: +r.lat, lng: +r.lon };
  });
}

/**
 * Cari titik dari teks bebas.
 * Hasil: { point } bila koordinat pasti (dari link), atau { hits: [...] } daftar tempat untuk dipilih.
 */
export async function findPlace(input) {
  let q = String(input || '').trim();
  if (q.length < 3) throw new Error('Ketik nama tempat/alamat, atau tempel link Google Maps.');
  const direct = coordsFrom(q);
  if (direct) return { point: direct };
  if (isUrl(q)) {
    if (isShort(q)) {
      const full = await resolveShort(q);
      const p = coordsFrom(full);
      if (p) return { point: p, name: nameFrom(full) };
      q = nameFrom(full);
    } else {
      q = nameFrom(q);
    }
    if (!q) throw new Error('Koordinat tidak ditemukan di link ini. Di Google Maps, pilih tempatnya lalu tekan Bagikan › Salin link.');
  }
  let hits = await nominatim(q, 'id');
  if (!hits.length) hits = await nominatim(q);
  if (!hits.length) throw new Error('Tempat tidak ditemukan. Coba nama yang lebih lengkap, mis. tambahkan kota.');
  return { hits };
}
