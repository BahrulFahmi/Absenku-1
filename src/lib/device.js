// Identitas perangkat untuk mencegah "titip akun".
// Setiap browser mendapat ID acak yang disimpan permanen, ditambah nama perangkat dari User-Agent.
// Backend nyata sebaiknya juga mencatat IP dan memakai cookie httpOnly untuk ID ini.

const KEY = 'absenku_device_v1';

function parseUA(ua) {
  let os = 'Perangkat lain', model = '', browser = 'Browser';
  let m;
  if ((m = ua.match(/Android\s([\d.]+)/))) {
    os = `Android ${m[1].split('.')[0]}`;
    const mm = ua.match(/Android[^;)]*;\s*([^;)]+?)(?:\s+Build|\))/);
    if (mm && mm[1] !== 'K' && !/^(wv|Linux|U)$/.test(mm[1])) model = mm[1].trim();
  } else if ((m = ua.match(/(iPhone|iPad|iPod).*?OS\s([\d_]+)/))) {
    model = m[1]; os = `iOS ${m[2].split('_')[0]}`;
  } else if (/Macintosh/.test(ua)) {
    os = navigator.maxTouchPoints > 1 ? 'iPadOS' : 'macOS';
    if (navigator.maxTouchPoints > 1) model = 'iPad';
  } else if ((m = ua.match(/Windows NT ([\d.]+)/))) {
    os = m[1] === '10.0' ? 'Windows 10/11' : 'Windows';
  } else if (/CrOS/.test(ua)) os = 'ChromeOS';
  else if (/Linux/.test(ua)) os = 'Linux';

  if ((m = ua.match(/EdgA?\/(\d+)/))) browser = `Edge ${m[1]}`;
  else if ((m = ua.match(/SamsungBrowser\/(\d+)/))) browser = `Samsung Internet ${m[1]}`;
  else if ((m = ua.match(/OPR\/(\d+)/))) browser = `Opera ${m[1]}`;
  else if ((m = ua.match(/(?:Firefox|FxiOS)\/(\d+)/))) browser = `Firefox ${m[1]}`;
  else if ((m = ua.match(/(?:Chrome|CriOS)\/(\d+)/))) browser = `Chrome ${m[1]}`;
  else if ((m = ua.match(/Version\/(\d+).*Safari/))) browser = `Safari ${m[1]}`;
  const mobile = /Mobi|iPhone|Android/.test(ua);
  return { os, model, browser, type: mobile ? 'Ponsel' : model === 'iPad' ? 'Tablet' : 'Komputer' };
}

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
}

/** Info perangkat saat ini: { id, label, os, model, browser, type }. */
export function deviceInfo() {
  let d = load();
  if (!d?.id) {
    const a = new Uint32Array(2); crypto.getRandomValues(a);
    d = { id: 'dv-' + a[0].toString(36) + a[1].toString(36) };
  }
  const p = parseUA(navigator.userAgent);
  if (d.model) p.model = d.model; // model dari Client Hints (Android Chrome)
  const info = { ...d, ...p };
  info.label = [p.model || p.type, p.os, p.browser].join(' · ');
  localStorage.setItem(KEY, JSON.stringify({ id: info.id, model: d.model || '' }));
  return info;
}

/** Android Chrome menyembunyikan model di User-Agent; ambil lewat Client Hints sekali saja. */
export function loadDeviceModel() {
  const uad = navigator.userAgentData;
  if (!uad?.getHighEntropyValues) return;
  uad.getHighEntropyValues(['model']).then((v) => {
    if (!v.model) return;
    const d = load() || {};
    if (d.id) localStorage.setItem(KEY, JSON.stringify({ ...d, model: v.model }));
    else localStorage.setItem(KEY, JSON.stringify({ id: deviceInfo().id, model: v.model }));
  }).catch(() => {});
}
