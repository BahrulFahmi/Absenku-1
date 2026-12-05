// Cache data aplikasi + mekanisme subscribe untuk React.
// Data asli ada di Supabase; save() mengirim perubahan cache ke server (lihat sync.js).

const SES_KEY = 'absenku_session_v2';

export const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage penuh / diblokir */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* abaikan */ } },
};

export const store = { db: null, session: null, version: 0 };
const listeners = new Set();

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit() { store.version++; listeners.forEach((l) => l()); }

let saver = null;
export function setSaver(fn) { saver = fn; }

export function loadRaw() { return { session: ls.get(SES_KEY) }; }

const persisted = (s) => ({ userId: s.userId, last: s.last, deviceId: s.deviceId });

/** Render ulang lalu kirim perubahan ke server. Mengembalikan promise flush. */
export function save() {
  emit();
  const p = saver ? saver() : Promise.resolve();
  p.catch(() => {}); // error ditangani sync.js (toast + muat ulang)
  return p;
}

export function setSession(s) {
  store.session = s;
  if (s) ls.set(SES_KEY, persisted(s)); else ls.del(SES_KEY);
  emit();
}
// Memperbarui waktu aktivitas sesi tanpa memicu render ulang.
export function persistSession() { if (store.session) ls.set(SES_KEY, persisted(store.session)); }
