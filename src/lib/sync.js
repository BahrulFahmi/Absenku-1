// Lapisan data Supabase.
// Aplikasi tetap bekerja dengan cache sinkron (store.db). Setelah setiap perubahan (save()),
// flush() membandingkan cache dengan salinan terakhir dari server lalu mengirim insert/update/delete.
// Aturan bisnis kritis tetap dijaga server (RLS + trigger); bila server menolak, cache dimuat ulang.
import { createClient } from '@supabase/supabase-js';
import { store, emit } from './store.js';
import { TABLES, toRow, fromRow, recordsOf } from './schema.js';
import { ymd, addDays } from './utils.js';

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_KEY;
export const configured = !!(URL && KEY);
export const sb = createClient(URL || 'http://localhost', KEY || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'absenku_auth' },
});

let tail = Promise.resolve(); // antrean kirim (flush) berurutan
const snap = new Map(); // key -> Map(id -> baris terakhir dari server)
// Salinan dalam: cache sering diubah in-place (mis. array devices), jadi snapshot tidak boleh berbagi referensi.
const clone = (row) => JSON.parse(JSON.stringify(row));
let snapSettings = '';
const settingsRow = () => ({ data: store.db.settings, role_perms: store.db.rolePerms });

function collection(key) {
  if (key === 'payrollRecords') return recordsOf(store.db.payroll);
  return (store.db[key] || []).filter((o) => !o._dir);
}
function remember() {
  for (const t of TABLES) {
    const m = new Map();
    for (const o of collection(t.key)) m.set(o.id, clone(toRow(t, o)));
    snap.set(t.key, m);
  }
  snapSettings = JSON.stringify(settingsRow());
}

/* ---------- Muat data ---------- */
async function fetchAll(table, build, max = Infinity) {
  const out = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await build(sb.from(table).select('*')).range(from, Math.min(from + 999, max - 1));
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

const QUERY = {
  attendance: (q) => q.gte('date', addDays(ymd(), -400)).order('date', { ascending: false }),
  audit: (q) => q.order('at', { ascending: false }),
  notifications: (q) => q.order('at', { ascending: false }),
  waOutbox: (q) => q.order('at', { ascending: false }),
  holidays: (q) => q.order('date'),
  requests: (q) => q.order('created_at'),
};
const MAX = { audit: 3000, notifications: 300, waOutbox: 500 };

// Muat ulang tidak boleh menimpa perubahan lokal yang belum terkirim:
// tunggu antrean kirim selesai, dan buang hasil muat bila ada perubahan baru selama mengambil data.
let mutations = 0;
export async function loadAll() {
  for (let i = 0; i < 5; i++) {
    await tail;
    const m0 = mutations;
    const db = await fetchDb();
    if (m0 === mutations && idle()) { apply(db); return db; }
  }
  const db = await fetchDb();
  apply(db);
  return db;
}
function apply(db) {
  store.db = db;
  remember();
  emit();
}

async function fetchDb() {
  const uid = (await sb.auth.getSession()).data.session?.user.id;
  if (!uid) throw new Error('Sesi berakhir. Silakan login kembali.');
  const [setRes, dirRes, ...lists] = await Promise.all([
    sb.from('settings').select('*').eq('id', 1).single(),
    sb.rpc('directory'),
    ...TABLES.map((t) => fetchAll(t.table, (q) => (QUERY[t.key] ? QUERY[t.key](q) : q.order('id')), MAX[t.key])),
  ]);
  if (setRes.error) throw setRes.error;
  if (dirRes.error) throw dirRes.error;

  const db = { version: 3, settings: setRes.data.data, rolePerms: setRes.data.role_perms, trash: [] };
  // Data di Tempat Sampah dipisah: tidak tampil di daftar biasa dan tidak ikut disinkronkan.
  TABLES.forEach((t, i) => {
    db[t.key] = [];
    for (const r of lists[i]) {
      const o = fromRow(t, r);
      if (t.trash && r.deleted_at) db.trash.push({ kind: t.table, id: o.id, at: r.deleted_at, by: r.deleted_by || '', item: o });
      else db[t.key].push(o);
    }
  });
  db.trash.sort((a, b) => (a.at < b.at ? 1 : -1));
  for (const n of db.notifications) n.userId = n.userId || uid;
  const recs = db.payrollRecords;
  delete db.payrollRecords;
  for (const p of db.payroll) p.records = recs.filter((r) => r.payrollId === p.id).map((r) => r.data);

  // Rekan kerja yang datanya tidak boleh dibaca penuh: cukup nama & struktur (tidak disinkronkan).
  const empIds = new Set(db.employees.map((e) => e.id));
  const userIds = new Set(db.users.map((u) => u.id));
  for (const d of dirRes.data || []) {
    if (!empIds.has(d.id)) {
      db.employees.push({ id: d.id, nik: d.nik, name: d.name, deptId: d.dept_id, posId: d.pos_id, supervisorId: d.supervisor_id,
        active: d.active, shiftId: d.shift_id, locationIds: [], email: '', phone: d.phone || '', address: '', _dir: true });
    }
    if (d.user_id && !userIds.has(d.user_id)) {
      db.users.push({ id: d.user_id, username: '', employeeId: d.id, roles: d.is_hr ? ['employee', 'admin'] : ['employee'],
        active: d.user_active, devices: [], _dir: true });
    }
  }
  return db;
}

/* ---------- Unggah berkas (selfie & lampiran) ---------- */
async function dataUrlBlob(u) { return (await fetch(u)).blob(); }
const rand = () => Math.random().toString(36).slice(2, 8);

async function uploadFiles() {
  for (const a of store.db.attendance || []) {
    for (const k of ['checkIn', 'checkOut', 'otStart', 'otEnd']) {
      const g = a[k];
      if (!g || typeof g.photo !== 'string' || !g.photo.startsWith('data:')) continue;
      const path = `${a.employeeId}/${a.date}-${{ checkIn: 'masuk', checkOut: 'pulang', otStart: 'lembur-mulai', otEnd: 'lembur-selesai' }[k]}-${rand()}.jpg`;
      const { error } = await sb.storage.from('selfies').upload(path, await dataUrlBlob(g.photo), { contentType: 'image/jpeg' });
      if (error) throw new Error('Gagal mengunggah foto selfie. Periksa koneksi lalu coba lagi.');
      g.photo = 'sb:selfies/' + path;
    }
  }
  for (const r of store.db.requests || []) {
    const f = r.attachment?._file;
    if (!f) continue;
    const path = `${r.employeeId}/${r.id}-${f.name.replace(/[^\w.-]+/g, '_')}`;
    const { error } = await sb.storage.from('attachments').upload(path, f, { contentType: f.type });
    if (error) throw new Error('Gagal mengunggah lampiran. Periksa koneksi lalu coba lagi.');
    r.attachment = { name: r.attachment.name, size: r.attachment.size, type: r.attachment.type, path: 'attachments/' + path };
  }
}

/** URL sementara untuk berkas privat ("sb:bucket/path"). */
const urlCache = new Map();
export async function fileUrl(ref) {
  if (!ref || !ref.startsWith('sb:') && !ref.startsWith('attachments/')) return ref;
  const full = ref.replace(/^sb:/, '');
  const hit = urlCache.get(full);
  if (hit && hit.until > Date.now()) return hit.url;
  const i = full.indexOf('/');
  const { data, error } = await sb.storage.from(full.slice(0, i)).createSignedUrl(full.slice(i + 1), 600);
  if (error) return null;
  urlCache.set(full, { url: data.signedUrl, until: Date.now() + 540000 });
  return data.signedUrl;
}

/* ---------- Kirim perubahan ---------- */
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function applyReturned(t, rows) {
  const list = store.db[t.key];
  for (const row of rows || []) {
    const o = list.find((x) => x.id === row.id);
    if (o) Object.assign(o, fromRow(t, row));
  }
}

/** Objek cache yang sudah diubah server (mis. Edge Function): samakan salinan server agar tidak dikirim ulang. */
export function acceptServer(key, obj) {
  const t = TABLES.find((x) => x.key === key);
  const m = snap.get(key);
  if (t && m && m.has(obj.id)) m.set(obj.id, clone(toRow(t, obj)));
}

async function doFlush() {
  if (!store.db || !store.session) return;
  // Kirim hanya untuk cache & akun saat flush dimulai. Bila cache diganti di tengah jalan
  // (logout / login akun lain), hentikan agar data kosong tidak pernah terkirim.
  const db0 = store.db, uid0 = store.session.userId;
  const stale = () => store.db !== db0 || store.session?.userId !== uid0;
  await uploadFiles();
  if (stale()) return;
  if (JSON.stringify(settingsRow()) !== snapSettings) {
    const { error } = await sb.from('settings').update(settingsRow()).eq('id', 1);
    if (error) throw error;
    snapSettings = JSON.stringify(settingsRow());
  }
  let changed = false;
  for (const t of TABLES) {
    if (stale()) return;
    const prev = snap.get(t.key) || new Map();
    const objs = collection(t.key);
    const ins = [], upd = [];
    const ids = new Set();
    for (const o of objs) {
      ids.add(o.id);
      const row = toRow(t, o);
      const old = prev.get(o.id);
      if (!old) { if (!t.noInsert) ins.push(row); continue; }
      if (t.insertOnly) continue;
      const diff = {};
      for (const k of new Set([...Object.keys(row), ...Object.keys(old)])) if (!same(row[k], old[k])) diff[k] = row[k] ?? null;
      if (Object.keys(diff).length) upd.push({ id: o.id, row, diff });
    }
    const del = t.noDelete || t.insertOnly ? [] : [...prev.keys()].filter((id) => !ids.has(id));

    if (ins.length) {
      let q = sb.from(t.table).insert(ins);
      if (t.returning) q = q.select();
      const { data, error } = await q;
      if (error) throw error;
      if (t.returning) applyReturned(t, data);
      changed = true;
    }
    if (upd.length) {
      if (t.bulk) {
        const { error } = await sb.from(t.table).upsert(upd.map((u) => u.row));
        if (error) throw error;
      } else {
        const res = await Promise.all(upd.map((u) => {
          const q = sb.from(t.table).update(u.diff).eq('id', u.id);
          return t.returning ? q.select() : q;
        }));
        const bad = res.find((r) => r.error);
        if (bad) throw bad.error;
        if (t.returning) res.forEach((r) => applyReturned(t, r.data));
      }
      changed = true;
    }
    if (del.length) {
      const { error } = await sb.from(t.table).delete().in('id', del);
      if (error) throw error;
      changed = true;
    }
    const m = new Map();
    for (const o of collection(t.key)) m.set(o.id, clone(toRow(t, o)));
    snap.set(t.key, m);
  }
  if (changed) emit();
}

let queued = null;
let running = 0;
const errorHandlers = new Set();
export const onSyncError = (fn) => { errorHandlers.add(fn); return () => errorHandlers.delete(fn); };

/** Kirim semua perubahan cache ke server. Promise ditolak bila server menolak. */
export function flush() {
  mutations++;
  if (queued) return queued;
  const p = tail.then(async () => { queued = null; running++; try { await doFlush(); } finally { running--; } });
  queued = p;
  tail = p.catch(() => {});
  p.catch((err) => {
    // Server menolak: kembalikan cache ke data server. Pesan ditampilkan bila pemanggil tidak menanganinya.
    setTimeout(() => {
      if (!err.handled) errorHandlers.forEach((fn) => fn(err));
      loadAll().catch(() => {});
    }, 0);
  });
  return p;
}
/** Tunggu semua pengiriman selesai (dipakai sebelum logout). */
export async function settle() {
  for (let i = 0; i < 10 && !idle(); i++) await tail;
}

/** Seperti flush(), tetapi error ditandai sudah ditangani pemanggil. */
export async function commit() {
  try { await flush(); } catch (e) { e.handled = true; throw new Error(e.message || 'Gagal menyimpan ke server.'); }
}

export const idle = () => !queued && running === 0;
