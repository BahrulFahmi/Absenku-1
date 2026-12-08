// Utilitas waktu, format, ekspor, dan cetak.
// Semua tanggal/jam ditampilkan mengikuti zona waktu perusahaan (TZ).

export let TZ = 'Asia/Makassar';
export function setTZ(t) { TZ = t; }

export const pad = (n) => String(n).padStart(2, '0');
export const uid = (p) => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
export const fail = (m) => { throw new Error(m); };
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ymd(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export function hm(d) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(d));
}
export function hms(d = new Date()) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(d);
}
// s = 'YYYY-MM-DD'
export function dDate(s, opt = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!s) return '—';
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', ...opt }).format(new Date(s + 'T12:00:00Z'));
}
export const dDay = (s) => dDate(s, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const dLongDay = (s) => dDate(s, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export function dLong(d = new Date()) {
  return new Intl.DateTimeFormat('id-ID', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}
export function dTime(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('id-ID', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}
export const toMin = (t) => { const [a, b] = String(t).split(':').map(Number); return a * 60 + b; };
export const minNow = (d = new Date()) => toMin(hm(d));
export const dow = (s) => new Date(s + 'T12:00:00Z').getUTCDay();
export function addDays(s, n) {
  const d = new Date(s + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5) + 1;
export function monthRange(p) {
  const [y, m] = p.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${p}-01`, `${p}-${pad(last)}`];
}
export function monthName(p) {
  const [y, m] = p.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 15)));
}
export function prevMonth(p) {
  const [y, m] = p.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
}
export const rp = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
export function dur(min) {
  if (min == null || isNaN(min)) return '—';
  return `${Math.floor(min / 60)}j ${pad(min % 60)}mnt`;
}
export const fmtDist = (m) => (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' km');

// Jarak dua koordinat (meter), rumus Haversine.
export function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000, r = (x) => (x * Math.PI) / 180;
  const dLat = r(lat2 - lat1), dLng = r(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Offset zona waktu (menit) pada tanggal tertentu.
function tzOffset(date) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(date);
  const g = (t) => +p.find((x) => x.type === t).value;
  return (Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute')) - Math.floor(date.getTime() / 60000) * 60000) / 60000;
}
// ISO timestamp untuk tanggal 'YYYY-MM-DD' + menit sejak 00:00 di zona perusahaan.
export function atTime(day, mins) {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, mins);
  return new Date(guess - tzOffset(new Date(guess)) * 60000).toISOString();
}

export const initials = (s) => String(s || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
export const byCreated = (a, b) => b.createdAt.localeCompare(a.createdAt);

export function downloadCSV(name, cols, rows) {
  const q = (v) => {
    let s = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s; // cegah CSV injection
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const txt = '﻿' + [cols, ...rows].map((r) => r.map(q).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

const PRINT_CSS = `
body{font-family:Inter,system-ui,Segoe UI,Roboto,sans-serif;color:#1e2125;margin:28px;font-size:12.5px}
h1{font-size:18px;margin:0 0 4px} .muted{color:#747982} .small{font-size:11.5px}
table{width:100%;border-collapse:collapse;margin-top:10px} th,td{border-bottom:1px solid #d6d9de;padding:6px 6px;text-align:left}
th{background:#f0f1f3} .num{text-align:right}
.slip-head{display:flex;justify-content:space-between;border-bottom:2px solid #1d4ed8;padding-bottom:10px;margin-bottom:12px}
.slip-co{font-weight:700;font-size:16px} .right{text-align:right}
.slip-id{display:grid;grid-template-columns:110px 1fr 110px 1fr;gap:4px 10px;margin:0 0 14px} .slip-id dt{color:#747982} .slip-id dd{margin:0;font-weight:500}
.slip-cols{display:grid;grid-template-columns:1fr 1fr;gap:16px} .slip-t th{background:none}
.slip-t tfoot td{font-weight:600;border-top:1px solid #9aa0a8}
.slip-net{display:flex;justify-content:space-between;background:#f0f1f3;padding:12px 14px;margin:14px 0 8px;border-radius:8px} .slip-net strong{font-size:17px}
@page{margin:14mm}`;

// Cetak / simpan PDF via dialog print browser (iframe tersembunyi, tanpa pop-up).
export function printHTML(title, html) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentDocument;
  d.open();
  d.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${title.replace(/</g, '')}</title><style>${PRINT_CSS}</style></head><body>${html}</body></html>`);
  d.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 1500); }, 250);
}
