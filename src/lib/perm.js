// Izin kamera & lokasi: diminta sekali, lalu dipakai ulang.
// - Status izin dibaca lewat Permissions API agar karyawan tidak ditanya lagi bila sudah "Izinkan".
// - Aliran kamera dipakai ulang selama popup absen terbuka (ulangi foto tidak meminta izin lagi).
// - Lokasi diambil bersamaan saat kamera terbuka, jadi hanya satu permintaan GPS per absen.

const CAM = { video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } }, audio: false };
let cam = null;
let fix = null;
let watchId = null;

export async function permState(name) {
  try { return (await navigator.permissions.query({ name })).state; } catch { return 'unknown'; }
}

/** 'granted' bila kamera & lokasi sudah diizinkan, 'denied' bila salah satu ditolak, selain itu 'prompt'. */
export async function accessState() {
  const [c, g] = await Promise.all([permState('camera'), permState('geolocation')]);
  if (c === 'denied' || g === 'denied') return { state: 'denied', camera: c, geo: g };
  if (c === 'granted' && g === 'granted') return { state: 'granted', camera: c, geo: g };
  return { state: 'prompt', camera: c, geo: g };
}

export async function getCamera() {
  if (cam && cam.getVideoTracks().some((t) => t.readyState === 'live')) return cam;
  if (!navigator.mediaDevices?.getUserMedia) {
    const e = new Error('unsupported'); e.name = 'NotSupportedError'; throw e;
  }
  cam = await navigator.mediaDevices.getUserMedia(CAM);
  return cam;
}
export function releaseCamera() {
  cam?.getTracks().forEach((t) => t.stop());
  cam = null;
}

/** Mulai ambil lokasi di latar selama popup absen terbuka. */
export function watchGeo() {
  if (watchId != null || !('geolocation' in navigator)) return;
  watchId = navigator.geolocation.watchPosition(
    (p) => { fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy), at: Date.now() }; },
    () => {},
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
  );
}
export function stopGeo() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}
/** Lokasi terbaru bila belum lebih dari maxAge ms. */
export function recentFix(maxAge = 30000) {
  return fix && Date.now() - fix.at <= maxAge ? { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy } : null;
}

/** Minta kedua izin sekaligus (satu kali), lalu lepas kamera. */
export async function requestAll() {
  const out = { camera: false, geo: false };
  try { await getCamera(); out.camera = true; } catch { /* ditangani pemanggil */ }
  releaseCamera();
  out.geo = await new Promise((res) => {
    if (!('geolocation' in navigator)) return res(false);
    navigator.geolocation.getCurrentPosition(
      (p) => { fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy), at: Date.now() }; res(true); },
      () => res(false),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  });
  return out;
}
