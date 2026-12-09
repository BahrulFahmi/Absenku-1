// Lapisan aksi aplikasi: setiap fungsi memeriksa hak akses (guard), memvalidasi input,
// menulis audit log, lalu menyimpan ke cache. save() mengirim perubahan ke Supabase (sync.js),
// tempat RLS & trigger memeriksa ulang aturan yang sama di server.
import { store, save, setSession, persistSession, loadRaw, setSaver, emit } from './store.js';
import { sb, loadAll, flush, commit, settle, onSyncError, configured } from './sync.js';
import {
  setTZ, ymd, hm, toMin, minNow, atTime, addDays, dur, daysBetween, haversine, fmtDist, dDate, monthName, uid, fail, EMAIL_RE,
} from './utils.js';
import {
  emp, dept, pos, loc, shift, empName, recOf, isWorkday, recomputeStatus, leaveRemaining, approverEmp,
  calcRecord, recalc, empStats, breakAllowed, workDur, otMinOf, REQ_TYPES, LEAVE_TYPES, CORR_KINDS,
} from './domain.js';
import { me, myEmp, can, guard, canDecide, actorName, ROLES, isSuper } from './rbac.js';
import { queueWA, normalizePhone, WA_TEMPLATES, WA_EVENTS } from './wa.js';
import { recentFix } from './perm.js';
import { deviceInfo } from './device.js';

const db = () => store.db;
const nowIso = () => new Date().toISOString();

/* ---------- Inisialisasi ---------- */
const DEFAULT_SETTINGS = { company: '', appName: 'AbsenKu', tz: 'Asia/Jakarta', theme: 'teduh', sessionMin: 30, wa: { enabled: false, events: {}, templates: {} } };
function emptyDb(pub) {
  return {
    version: 3, settings: { ...DEFAULT_SETTINGS, ...(pub || {}) }, rolePerms: {},
    departments: [], positions: [], locations: [], shifts: [], holidays: [], employees: [], users: [], attendance: [],
    requests: [], payroll: [], announcements: [], notifications: [], audit: [], waOutbox: [],
  };
}
let publicSettings = null;
async function loadPublic() {
  if (!publicSettings) {
    const { data } = await sb.rpc('public_settings');
    publicSettings = Object.fromEntries(Object.entries(data || {}).filter(([, v]) => v != null));
  }
  return publicSettings;
}
export { onSyncError, configured };

/** Dipanggil sekali saat aplikasi dibuka: pulihkan sesi Supabase bila masih berlaku. */
export async function initStore() {
  setSaver(flush);
  store.db = emptyDb(configured ? await loadPublic().catch(() => null) : null);
  setTZ(store.db.settings.tz);
  if (!configured) return;
  const raw = loadRaw();
  const { data } = await sb.auth.getSession();
  if (data.session && raw.session && raw.session.userId === data.session.user.id) {
    try {
      await loadAll();
      setTZ(store.db.settings.tz);
      // Tidak ada logout otomatis: sesi bertahan sampai pengguna keluar sendiri atau data browser dihapus.
      store.session = { ...raw.session };
      const u = me();
      if (!u || u.active === false) throw new Error('inactive');
    } catch {
      store.session = null;
      await sb.auth.signOut().catch(() => {});
      store.db = emptyDb(publicSettings);
    }
  } else if (data.session) {
    await sb.auth.signOut().catch(() => {});
  }
  emit();
}

/** Muat ulang data dari server (dipanggil saat jendela kembali aktif). */
let lastRefresh = 0;
export async function refresh(force = false) {
  if (!store.session || (!force && Date.now() - lastRefresh < 20000)) return;
  lastRefresh = Date.now();
  try { await flush(); await loadAll(); } catch { /* ditangani sync.js */ }
}

/* ---------- Audit & notifikasi ---------- */
export function audit(action, object, summary, extra = {}) {
  db().audit.unshift({ id: uid('lg'), at: nowIso(), actor: actorName(), action, object, summary, ...extra });
  if (db().audit.length > 3000) db().audit.length = 3000;
}
export function notify(employeeId, text) {
  const u = db().users.find((x) => x.employeeId === employeeId);
  if (u) db().notifications.unshift({ id: uid('n'), userId: u.id, text, at: nowIso(), read: false });
}
export function readAllNotif() {
  const u = me();
  db().notifications.forEach((n) => { if (n.userId === u.id) n.read = true; });
  save();
}

/* ---------- Autentikasi ---------- */
export const accountEmail = (u) => (u.employeeId ? emp(u.employeeId)?.email : u.email) || u.username;

// Catat perangkat yang dipakai akun; tandai perangkat baru & perangkat yang juga dipakai akun lain (titip akun).
const userName = (x) => (x.employeeId && emp(x.employeeId)?.name) || x.username || x.email || 'akun lain';
function trackDevice(u) {
  const d = deviceInfo();
  const at = nowIso();
  u.devices = u.devices || [];
  const known = u.devices.find((x) => x.id === d.id);
  const isNew = u.devices.length > 0 && !known;
  // Nama akun lain di perangkat ini dicek server saat login (device_users), karena karyawan tidak boleh membaca akun lain.
  const others = (store.session?.sharedWith || []).map((name) => ({ username: name }));
  if (known) Object.assign(known, { label: d.label, last: at, count: (known.count || 0) + 1 });
  else u.devices.unshift({ id: d.id, label: d.label, first: at, last: at, count: 1 });
  u.devices.sort((a, b) => b.last.localeCompare(a.last));
  if (u.devices.length > 10) u.devices.length = 10;
  const warn = [];
  if (isNew) warn.push('Perangkat baru untuk akun ini');
  if (others.length) warn.push('Perangkat yang sama dipakai ' + others.map(userName).join(', '));
  return { device: { id: d.id, label: d.label }, warn };
}
/** Akun lain yang pernah login dari perangkat ini (untuk tampilan admin). */
export function deviceSharedWith(deviceId, exceptUserId) {
  return db().users.filter((x) => x.id !== exceptUserId && (x.devices || []).some((v) => v.id === deviceId)).map(userName);
}

/** Pesan error dari Edge Function (body JSON { error }). */
async function fnError(error, fallback) {
  try { const b = await error.context.json(); if (b?.error) return b.error; } catch { /* bukan JSON */ }
  return fallback;
}
async function callFn(name, body, fallback) {
  const { data, error } = await sb.functions.invoke(name, { body });
  if (error) fail(await fnError(error, fallback));
  return data;
}

// Login diverifikasi Edge Function auth-login: PIN saja (unik per perusahaan) atau email + kata sandi.
export async function login(identifier, secret, method = 'password') {
  const id = method === 'pin' ? '' : String(identifier || '').trim().toLowerCase();
  if (method !== 'pin' && !id) fail('Email wajib diisi.');
  if (!secret) fail(method === 'pin' ? 'PIN wajib diisi.' : 'Kata sandi wajib diisi.');
  if (method === 'pin' && !/^\d{6}$/.test(secret)) fail('PIN terdiri dari 6 angka.');
  const res = await callFn('auth-login', { identifier: id, secret, method }, 'Login gagal. Periksa koneksi lalu coba lagi.');
  const auth = res.token_hash
    ? await sb.auth.verifyOtp({ token_hash: res.token_hash, type: 'magiclink' })
    : await sb.auth.setSession(res.session);
  if (auth.error || !auth.data.session) fail('Login gagal. Coba lagi.');
  const userId = auth.data.session.user.id;
  try {
    await loadAll();
  } catch {
    await sb.auth.signOut();
    fail('Gagal memuat data. Periksa koneksi lalu coba lagi.');
  }
  setTZ(store.db.settings.tz);
  const u = db().users.find((x) => x.id === userId);
  const e = u?.employeeId && emp(u.employeeId);
  if (!u || u.active === false || (e && !e.active)) { await sb.auth.signOut(); store.db = emptyDb(publicSettings); fail('Akun Anda nonaktif. Hubungi admin.'); }
  const d = deviceInfo();
  const { data: shared } = await sb.rpc('device_users', { device: d.id });
  store.session = { userId, last: Date.now(), deviceId: d.id, sharedWith: shared || [] };
  const dv = trackDevice(u);
  audit('Login', `Akun ${accountEmail(u)}`, `${method === 'pin' ? 'Login dengan PIN' : 'Login dengan kata sandi'} · ${dv.device.label}${dv.warn.length ? ' · ' + dv.warn.join('; ') : ''}`, { device: dv.device, warn: dv.warn });
  setSession(store.session);
  save();
}
export async function logout(reason = 'Logout') {
  const u = me();
  if (u) { audit('Logout', `Akun ${accountEmail(u)}`, reason); await save().catch(() => {}); }
  await settle();
  setSession(null);
  store.db = emptyDb(publicSettings || store.db?.settings);
  emit();
  await sb.auth.signOut().catch(() => {});
}

/* ---------- PIN ---------- */
export async function resetPin(empId) {
  guard('employee.manage');
  const e = emp(empId);
  const u = e && db().users.find((x) => x.employeeId === e.id);
  if (!u) fail('Akun tidak ditemukan.');
  // PIN dibuat server agar unik (login cukup dengan PIN).
  const { pin } = await callFn('admin-users', { action: 'reset_pin', employeeId: e.id }, 'Gagal mengganti PIN.');
  audit('Reset PIN', `Akun ${e.email}`, 'PIN baru dibuat oleh HR');
  notify(e.id, 'PIN login Anda telah direset oleh HR. Minta PIN baru kepada HR.');
  save();
  return pin;
}

/* ---------- Lokasi (GPS) ---------- */
export function getPosition(src) {
  if (src === 'demo-in' || src === 'demo-out') {
    if (!db().settings.demoMode) return Promise.reject(new Error('Lokasi simulasi tidak tersedia.'));
    const e = myEmp();
    const l = loc(e.locationIds[0]) || db().locations[0];
    if (src === 'demo-in') {
      const a = Math.random() * Math.PI * 2, r = Math.random() * l.radius * 0.6;
      return Promise.resolve({ lat: l.lat + (r * Math.cos(a)) / 111320, lng: l.lng + (r * Math.sin(a)) / (111320 * Math.cos((l.lat * Math.PI) / 180)), accuracy: 12, simulated: true });
    }
    return Promise.resolve({ lat: l.lat + 0.02, lng: l.lng + 0.015, accuracy: 15, simulated: true });
  }
  const f = recentFix(30000); // lokasi yang sudah diambil saat kamera terbuka
  if (f) return Promise.resolve(f);
  return new Promise((res, rej) => {
    if (!('geolocation' in navigator)) return rej(new Error('Browser tidak mendukung GPS/geolokasi.'));
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      (err) => rej(new Error({
        1: 'Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini di pengaturan browser, lalu coba lagi.',
        2: 'Lokasi tidak dapat ditentukan. Pastikan GPS aktif dan coba di area terbuka.',
        3: 'Waktu pengambilan lokasi habis. Coba lagi.',
      }[err.code] || 'Gagal mengambil lokasi.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 15000 },
    );
  });
}

/* ---------- Absensi karyawan ---------- */
function geoErr(near) {
  const e = new Error(`Anda berada ${fmtDist(near.d)} dari ${near.l.name}. Radius yang diizinkan ${near.l.radius} m. Absensi tidak disimpan.`);
  e.near = near;
  return e;
}
export async function attend(kind, p, note = '', photo = null) {
  guard('portal');
  const e = myEmp();
  const S = db().settings;
  if (!e || !e.active) fail('Akun tidak aktif.');
  const ot = kind === 'otIn' || kind === 'otOut'; // lembur: tanpa selfie, tetap wajib dalam radius
  if (ot) photo = null;
  else if (S.selfieRequired && !photo) fail('Foto selfie wajib diambil sebelum absen.');
  if (photo) {
    if (!/^data:image\/jpeg;base64,/.test(photo.data || '') || photo.data.length > 250000) fail('Foto selfie tidak valid. Ambil ulang foto.');
    if (photo.simulated && !S.demoMode) fail('Foto simulasi tidak diizinkan.');
  }
  const day = ymd(), t = new Date();
  const sh = shift(e.shiftId);
  if (!sh) fail('Anda belum memiliki jadwal kerja. Hubungi admin.');
  if (!S.demoMode && kind === 'in' && !isWorkday(e, day)) fail('Hari ini bukan hari kerja sesuai jadwal Anda.');
  if (p.simulated && !S.demoMode) fail('Lokasi simulasi tidak diizinkan.');
  const locs = e.locationIds.map(loc).filter((l) => l && l.active);
  if (!locs.length) fail('Belum ada lokasi absensi aktif yang ditugaskan kepada Anda.');
  const near = locs.map((l) => ({ l, d: haversine(p.lat, p.lng, l.lat, l.lng) })).sort((a, b) => a.d - b.d)[0];
  const inside = near.d <= near.l.radius;
  const dv = trackDevice(me());
  const geo = {
    at: t.toISOString(), lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6), accuracy: p.accuracy,
    locationId: near.l.id, distance: Math.round(near.d), valid: inside, simulated: !!p.simulated,
    device: dv.device.label, deviceId: dv.device.id, deviceWarn: dv.warn,
    photo: photo ? photo.data : null, photoSimulated: !!photo?.simulated,
  };
  let rec = recOf(e.id, day);
  if (ot) {
    // Lembur lewat tengah malam: selesaikan lembur yang dimulai kemarin.
    const prev = recOf(e.id, addDays(day, -1));
    if (kind === 'otOut' && !rec?.otStart && prev?.otStart && !prev.otEnd) rec = prev;
    if (!rec || !rec.checkOut) fail('Lakukan absen pulang terlebih dahulu sebelum mulai lembur.');
    if (kind === 'otIn') {
      if (rec.otStart) fail(`Lembur sudah dimulai pukul ${hm(rec.otStart.at)}.`);
      if (rec.earlyMin > 0) fail('Lembur tidak dapat dimulai karena Anda pulang lebih awal dari jadwal.');
      if (t - new Date(rec.checkOut.at) > 6 * 3600000) fail('Lembur harus dimulai paling lambat 6 jam setelah absen pulang.');
      if (!inside) throw geoErr(near);
      rec.otStart = geo;
      audit('Mulai lembur', `Absensi ${e.name}`, `${hm(t)} di ${near.l.name} (${fmtDist(near.d)}) · ${dv.device.label}`, { ref: rec.id, device: dv.device, warn: dv.warn });
    } else {
      if (!rec.otStart) fail('Lembur belum dimulai.');
      if (rec.otEnd) fail(`Lembur sudah selesai pukul ${hm(rec.otEnd.at)}.`);
      if (!inside) throw geoErr(near);
      rec.otEnd = geo;
      audit('Selesai lembur', `Absensi ${e.name}`, `${hm(t)} · ${dur(Math.round((t - new Date(rec.otStart.at)) / 60000))} · ${near.l.name}`, { ref: rec.id, device: dv.device, warn: dv.warn });
    }
    if (p.accuracy > S.accuracyLimit) rec.review = true;
    save();
    await commit();
    return { rec, near };
  }
  if (kind === 'in') {
    if (rec) fail(`Anda sudah check-in hari ini pukul ${hm(rec.checkIn.at)}.`);
    const n = minNow(t);
    if (!S.demoMode) {
      if (n < toMin(sh.open)) fail(`Check-in baru dibuka pukul ${sh.open}.`);
      if (n > toMin(sh.close)) fail(`Batas check-in pukul ${sh.close} sudah lewat. Ajukan koreksi absensi.`);
    }
    if (!inside) throw geoErr(near);
    const lm = n - toMin(sh.start);
    const late = lm > sh.tolerance;
    rec = {
      id: uid('a'), employeeId: e.id, date: day, shiftId: sh.id, checkIn: geo, checkOut: null,
      status: late ? 'Terlambat' : 'Hadir', lateMin: late ? lm : 0, review: p.accuracy > S.accuracyLimit, corrected: false, note: note.trim(),
    };
    db().attendance.push(rec);
    audit('Check-in', `Absensi ${e.name}`, `${hm(t)} di ${near.l.name} (${fmtDist(near.d)}) · ${dv.device.label}${dv.warn.length ? ' · ' + dv.warn.join('; ') : ''}`, { ref: rec.id, device: dv.device, warn: dv.warn });
    queueWA('checkIn', e, { nama: e.name, jam: hm(t), lokasi: near.l.name, jarak: fmtDist(near.d), status: late ? `Terlambat ${lm} menit` : 'Tepat waktu' });
  } else {
    if (!rec) fail('Check-out hanya dapat dilakukan setelah check-in yang valid.');
    if (rec.checkOut) fail(`Anda sudah check-out pukul ${hm(rec.checkOut.at)}.`);
    if (S.checkoutInRadius && !inside) throw geoErr(near);
    if (rec.breakStart && !rec.breakEnd) endBreak(rec, sh, geo.at); // istirahat otomatis selesai saat pulang
    rec.checkOut = geo;
    const early = toMin(sh.end) - minNow(t);
    rec.earlyMin = early > (sh.earlyTol || 0) ? early : 0;
    if (p.accuracy > S.accuracyLimit) rec.review = true;
    if (note.trim()) rec.note = (rec.note ? rec.note + ' | ' : '') + note.trim();
    audit('Check-out', `Absensi ${e.name}`, `${hm(t)} di ${near.l.name} (${fmtDist(near.d)}) · ${dv.device.label}${dv.warn.length ? ' · ' + dv.warn.join('; ') : ''}`, { ref: rec.id, device: dv.device, warn: dv.warn });
    queueWA('checkOut', e, { nama: e.name, jam: hm(t), lokasi: near.l.name, jarak: fmtDist(near.d), durasi: workDur(rec) });
  }
  save();
  await commit(); // jam & lokasi diverifikasi ulang server; rec diperbarui dengan data server
  return { rec, near };
}

/* ---------- Istirahat ---------- */
function endBreak(rec, sh, at) {
  rec.breakEnd = at;
  const used = Math.round((new Date(rec.breakEnd) - new Date(rec.breakStart)) / 60000);
  const over = used - breakAllowed(sh);
  rec.breakOver = over > (sh?.breakTol || 0) ? over : 0;
  return used;
}
export async function breakAction(kind) {
  guard('portal');
  const e = myEmp();
  const rec = recOf(e.id, ymd());
  const sh = shift(rec?.shiftId || e.shiftId);
  if (!rec) fail('Lakukan check-in terlebih dahulu.');
  if (rec.checkOut) fail('Anda sudah check-out hari ini.');
  if (kind === 'start') {
    if (rec.breakStart) fail(`Istirahat sudah dimulai pukul ${hm(rec.breakStart)}.`);
    rec.breakStart = nowIso();
    audit('Mulai istirahat', `Absensi ${e.name}`, hm(rec.breakStart), { ref: rec.id });
  } else {
    if (!rec.breakStart) fail('Istirahat belum dimulai.');
    if (rec.breakEnd) fail(`Istirahat sudah selesai pukul ${hm(rec.breakEnd)}.`);
    const used = endBreak(rec, sh, nowIso());
    audit('Selesai istirahat', `Absensi ${e.name}`, `${used} menit${rec.breakOver ? ` (lebih ${rec.breakOver} menit)` : ''}`, { ref: rec.id });
  }
  save();
  await commit();
  return rec;
}

/* ---------- Pengajuan ---------- */
const ALLOWED_FILES = ['application/pdf', 'image/jpeg', 'image/png'];
export async function createRequest(d) {
  guard('portal');
  const e = myEmp();
  const type = d.type;
  if (!REQ_TYPES.includes(type)) fail('Jenis pengajuan tidak valid.');
  const start = d.start;
  const end = type === 'Koreksi Absensi' ? start : d.end || start;
  if (!start) fail('Tanggal wajib diisi.');
  if (end < start) fail('Tanggal selesai tidak boleh sebelum tanggal mulai.');
  const reason = String(d.reason || '').trim();
  if (reason.length < 5) fail('Alasan minimal 5 karakter.');
  let startTime = '', endTime = '', correction = null;
  if (type === 'Izin Keluar Kantor') {
    startTime = d.startTime; endTime = d.endTime;
    if (!startTime || !endTime) fail('Jam mulai dan jam selesai wajib diisi.');
    if (endTime <= startTime) fail('Jam selesai harus setelah jam mulai.');
  }
  if (type === 'Koreksi Absensi') {
    if (start > ymd()) fail('Koreksi hanya untuk hari ini atau tanggal yang sudah lewat.');
    if (!CORR_KINDS.includes(d.corrKind)) fail('Pilih jenis koreksi.');
    if (!d.corrTime) fail('Jam yang diminta wajib diisi.');
    correction = { kind: d.corrKind, time: d.corrTime };
  }
  if (LEAVE_TYPES.includes(type)) {
    const clash = db().requests.find((r) => r.employeeId === e.id && LEAVE_TYPES.includes(r.type) && ['Menunggu Persetujuan', 'Disetujui'].includes(r.status) && r.start <= end && r.end >= start);
    if (clash) fail(`Sudah ada pengajuan ${clash.type} pada rentang tanggal tersebut.`);
  }
  if (type === 'Cuti') {
    if (start < ymd()) fail('Cuti diajukan untuk hari ini atau tanggal setelahnya.');
    const n = daysBetween(start, end), left = leaveRemaining(e);
    if (n > left) fail(`Sisa cuti Anda ${left} hari, sedangkan pengajuan ${n} hari.`);
  }
  let attachment = null;
  const file = d.file;
  if (file && file.size) {
    if (file.size > 2 * 1024 * 1024) fail('Ukuran lampiran maksimal 2 MB.');
    if (!ALLOWED_FILES.includes(file.type) || !/\.(pdf|jpe?g|png)$/i.test(file.name)) fail('Lampiran harus berformat PDF, JPG, atau PNG.');
    attachment = { name: file.name, size: file.size, type: file.type, _file: file }; // diunggah ke Storage saat disimpan
  }
  if (type === 'Sakit' && daysBetween(start, end) > 1 && !attachment) fail('Sakit lebih dari 1 hari wajib melampirkan surat dokter.');
  const ap = approverEmp(e);
  const at = nowIso();
  const r = {
    id: uid('r'), employeeId: e.id, type, start, end, startTime, endTime, reason, attachment, correction,
    status: 'Menunggu Persetujuan', approverId: ap ? ap.id : null, createdAt: at, history: [{ at, by: e.name, action: 'Dikirim', note: '' }],
  };
  db().requests.push(r);
  audit('Pengajuan dibuat', `${type} — ${e.name}`, dDate(start) + (end !== start ? ' s/d ' + dDate(end) : ''), { ref: r.id });
  if (ap) notify(ap.id, `Pengajuan ${type} baru dari ${e.name} menunggu persetujuan Anda.`);
  if (ap) queueWA('requestNew', ap, { atasan: ap.name, nama: e.name, jenis: type, tanggal: dDate(start) + (end !== start ? ' s/d ' + dDate(end) : ''), alasan: reason });
  notify(e.id, `Pengajuan ${type} berhasil dikirim.`);
  save();
  await commit();
  return r;
}
export function cancelRequest(id) {
  guard('portal');
  const r = db().requests.find((x) => x.id === id);
  if (!r || r.employeeId !== me().employeeId) fail('Pengajuan tidak ditemukan.');
  if (!['Menunggu Persetujuan', 'Perlu Revisi'].includes(r.status)) fail('Pengajuan yang sudah diputuskan tidak dapat dibatalkan.');
  r.status = 'Dibatalkan';
  r.history.push({ at: nowIso(), by: actorName(), action: 'Dibatalkan', note: '' });
  audit('Pengajuan dibatalkan', `${r.type} — ${empName(r.employeeId)}`, '-', { ref: r.id });
  save();
}
export function resubmitRequest(id, reason) {
  guard('portal');
  const r = db().requests.find((x) => x.id === id);
  if (!r || r.employeeId !== me().employeeId) fail('Pengajuan tidak ditemukan.');
  if (r.status !== 'Perlu Revisi') fail('Hanya pengajuan berstatus Perlu Revisi yang dapat dikirim ulang.');
  if (String(reason || '').trim().length < 5) fail('Alasan minimal 5 karakter.');
  r.reason = reason.trim();
  r.status = 'Menunggu Persetujuan';
  r.history.push({ at: nowIso(), by: actorName(), action: 'Dikirim ulang', note: '' });
  if (r.approverId) notify(r.approverId, `Pengajuan ${r.type} dari ${empName(r.employeeId)} telah direvisi.`);
  if (r.approverId) { const ap = emp(r.approverId), re = emp(r.employeeId); queueWA('requestNew', ap, { atasan: ap.name, nama: re.name, jenis: r.type + ' (revisi)', tanggal: dDate(r.start), alasan: r.reason }); }
  save();
}

function snapAtt(rec) {
  return rec ? { checkIn: rec.checkIn ? hm(rec.checkIn.at) : null, checkOut: rec.checkOut ? hm(rec.checkOut.at) : null, otStart: rec.otStart ? hm(rec.otStart.at) : null, otEnd: rec.otEnd ? hm(rec.otEnd.at) : null, status: rec.status } : null;
}
function applyCorrection(r) {
  const e = emp(r.employeeId), day = r.start, c = r.correction;
  const at = atTime(day, toMin(c.time));
  let rec = recOf(e.id, day);
  const before = snapAtt(rec);
  if (c.kind.includes('check-in')) {
    if (rec && rec.checkOut && new Date(at) >= new Date(rec.checkOut.at)) fail('Jam check-in yang diminta melewati jam check-out.');
    if (!rec) {
      rec = { id: uid('a'), employeeId: e.id, date: day, shiftId: e.shiftId, checkIn: null, checkOut: null, status: 'Hadir', lateMin: 0, review: false, corrected: true, note: '' };
      db().attendance.push(rec);
    }
    rec.checkIn = { ...(rec.checkIn || { lat: null, lng: null, accuracy: null, locationId: e.locationIds[0], distance: null, valid: null }), at, manual: true };
  } else {
    if (!rec || !rec.checkIn) fail('Tidak ada check-in pada tanggal tersebut. Ajukan koreksi check-in terlebih dahulu.');
    if (new Date(at) <= new Date(rec.checkIn.at)) fail('Jam check-out yang diminta harus setelah jam check-in.');
    rec.checkOut = { ...(rec.checkOut || { lat: null, lng: null, accuracy: null, locationId: rec.checkIn.locationId, distance: null, valid: null }), at, manual: true };
  }
  recomputeStatus(rec);
  rec.corrected = true;
  audit('Koreksi absensi diterapkan', `Absensi ${e.name} ${dDate(day)}`, `${c.kind} → ${c.time}`, { ref: rec.id, before, after: snapAtt(rec) });
}
export async function decideRequest(id, decision, note = '') {
  guard('request.approve');
  const r = db().requests.find((x) => x.id === id);
  if (!r) fail('Pengajuan tidak ditemukan.');
  if (!canDecide(r)) fail(r.status !== 'Menunggu Persetujuan' ? 'Pengajuan ini sudah diputuskan.' : 'Anda tidak berwenang memutuskan pengajuan ini.');
  if (!['Disetujui', 'Ditolak', 'Perlu Revisi'].includes(decision)) fail('Keputusan tidak valid.');
  note = String(note || '').trim();
  if (decision !== 'Disetujui' && note.length < 3) fail('Catatan wajib diisi untuk penolakan atau permintaan revisi.');
  if (decision === 'Disetujui' && r.type === 'Koreksi Absensi') applyCorrection(r);
  r.status = decision;
  r.history.push({ at: nowIso(), by: actorName(), action: decision, note });
  audit('Pengajuan ' + decision.toLowerCase(), `${r.type} — ${empName(r.employeeId)}`, note || '-', { ref: r.id });
  notify(r.employeeId, `Pengajuan ${r.type} (${dDate(r.start)}) ${decision.toLowerCase()}${note ? ': ' + note : ''}.`);
  const re = emp(r.employeeId);
  queueWA('requestDecision', re, { nama: re.name, jenis: r.type, tanggal: dDate(r.start) + (r.end !== r.start ? ' s/d ' + dDate(r.end) : ''), status: decision.toLowerCase(), catatan: note ? `
Catatan: ${note}` : '' });
  save();
  await commit();
}

/* ---------- Profil ---------- */
export function updateProfile(d) {
  guard('portal');
  const e = myEmp();
  const v = { email: String(d.email || '').trim().toLowerCase(), phone: String(d.phone || '').trim(), address: String(d.address || '').trim() };
  if (!EMAIL_RE.test(v.email)) fail('Format email tidak valid.');
  if (db().employees.some((x) => x.email === v.email && x.id !== e.id)) fail('Email sudah digunakan karyawan lain.');
  if (v.phone && !/^[0-9+\-\s]{8,20}$/.test(v.phone)) fail('Format nomor telepon tidak valid.');
  const before = { email: e.email, phone: e.phone, address: e.address };
  Object.assign(e, v);
  audit('Ubah profil', `Karyawan ${e.name}`, 'Informasi kontak diperbarui', { before, after: v });
  save();
}
export function savePrefs(prefs) {
  const u = me();
  u.prefs = prefs;
  save();
}

/* ---------- Karyawan ---------- */
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k !== 'password').map((k) => [k, o[k]]));
export async function saveEmployee(d, fd, id) {
  guard('employee.manage');
  const e = id ? emp(id) : null;
  if (id && !e) fail('Data karyawan tidak ditemukan.');
  const salaryOk = can('payroll.manage');
  const v = {
    nik: String(d.nik || '').trim(), name: String(d.name || '').trim(), email: String(d.email || '').trim().toLowerCase(),
    phone: String(d.phone || '').trim(), address: String(d.address || '').trim(), deptId: d.deptId, posId: d.posId,
    supervisorId: d.supervisorId || null, joinDate: d.joinDate, empStatus: d.empStatus, shiftId: d.shiftId,
    locationIds: [...new Set([...fd.getAll('locationIds'), ...db().locations.filter((l) => locRuleMatch(l, { deptId: d.deptId })).map((l) => l.id)])],
    base: salaryOk ? Number(d.base) : e?.base || 0,
    allowance: salaryOk ? Number(d.allowance || 0) : e?.allowance || 0,
    bank: salaryOk ? String(d.bank || '').trim() : e?.bank || '',
  };
  if (!v.nik) fail('ID karyawan wajib diisi.');
  if (db().employees.some((x) => x.nik.toLowerCase() === v.nik.toLowerCase() && x.id !== id)) fail('ID karyawan sudah digunakan.');
  if (v.name.length < 3) fail('Nama minimal 3 karakter.');
  if (!EMAIL_RE.test(v.email)) fail('Format email tidak valid.');
  if (db().employees.some((x) => x.email === v.email && x.id !== id)) fail('Email sudah terdaftar.');
  if (v.phone && !/^[0-9+\-\s]{8,20}$/.test(v.phone)) fail('Format nomor telepon tidak valid.');
  if (!dept(v.deptId) || !pos(v.posId)) fail('Departemen dan jabatan wajib dipilih.');
  if (!shift(v.shiftId)) fail('Shift wajib dipilih.');
  if (!v.locationIds.length) fail('Pilih minimal satu lokasi absensi.');
  if (!v.joinDate) fail('Tanggal bergabung wajib diisi.');
  if (id && v.supervisorId === id) fail('Karyawan tidak dapat menjadi atasan dirinya sendiri.');
  if (!(v.base >= 0) || !(v.allowance >= 0)) fail('Nominal gaji tidak valid.');

  const u = e ? db().users.find((x) => x.employeeId === e.id) : null;
  const isSuper = can('settings.manage');
  const picked = fd.getAll('roles');
  const roles = ['employee'];
  if (picked.includes('approver')) roles.push('approver');
  for (const r of ['admin', 'payroll']) if (isSuper ? picked.includes(r) : u && u.roles.includes(r)) roles.push(r);
  const pw = String(d.password || '');

  if (db().users.some((x) => !x.employeeId && (x.email || '').toLowerCase() === v.email)) fail('Email sudah dipakai akun lain.');
  const pwOk = (x) => x.length >= 8 && /[a-zA-Z]/.test(x) && /[0-9]/.test(x);
  let newPin = null;
  if (!e) {
    // Akun baru: login dengan email/ID + PIN dari HR. Kata sandi opsional.
    if (pw && !pwOk(pw)) fail('Kata sandi awal minimal 8 karakter berisi huruf dan angka (atau kosongkan untuk login dengan PIN saja).');
    const ne = { id: uid('e'), ...v, active: true };
    db().employees.push(ne);
    audit('Tambah karyawan', `Karyawan ${ne.name}`, `${ne.nik} · ${dept(ne.deptId).name} · PIN awal dibuat HR`);
    save();
    await commit();
    // Akun login dibuat di server (Supabase Auth) oleh Edge Function admin-users.
    ({ pin: newPin } = await callFn('admin-users', { action: 'create', employeeId: ne.id, roles, password: pw || undefined },
      'Data karyawan tersimpan, tetapi akun login gagal dibuat. Gunakan "Reset PIN" untuk mencoba lagi.'));
    await loadAll();
  } else {
    if (pw && !pwOk(pw)) fail('Kata sandi baru minimal 8 karakter berisi huruf dan angka.');
    const before = { ...e };
    Object.assign(e, v);
    const changed = Object.keys(v).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(v[k]));
    if (u) {
      const rb = u.roles.join(',');
      u.roles = roles;
      if (pw) changed.push('kata sandi');
      if (rb !== roles.join(',')) audit('Ubah role', `Akun ${u.username}`, `${rb} → ${roles.join(',')}`);
    }
    audit('Ubah data karyawan', `Karyawan ${e.name}`, changed.length ? 'Field: ' + changed.join(', ') : 'Tidak ada perubahan', { before: pick(before, changed), after: pick(e, changed) });
    save();
    await commit();
    if (pw && u) await callFn('admin-users', { action: 'set_password', employeeId: e.id, password: pw }, 'Gagal mengganti kata sandi.');
  }
  return { pin: newPin };
}
export function toggleEmployee(id) {
  guard('employee.manage');
  const e = emp(id);
  if (!e) fail('Data tidak ditemukan.');
  if (id === me().employeeId) fail('Anda tidak dapat menonaktifkan akun sendiri.');
  e.active = !e.active;
  const u = db().users.find((x) => x.employeeId === id);
  if (u) u.active = e.active;
  audit(e.active ? 'Aktifkan karyawan' : 'Nonaktifkan karyawan', `Karyawan ${e.name}`, e.active ? 'Akun diaktifkan' : 'Akun dinonaktifkan (riwayat tetap disimpan)');
  save();
}

/* ---------- Organisasi ---------- */
export function saveOrg(kind, id, name) {
  guard('org.manage');
  const list = kind === 'dept' ? db().departments : db().positions;
  const label = kind === 'dept' ? 'Departemen' : 'Jabatan';
  name = String(name || '').trim();
  if (name.length < 2) fail(`Nama ${label.toLowerCase()} minimal 2 karakter.`);
  if (list.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== id)) fail(`${label} dengan nama tersebut sudah ada.`);
  if (id) {
    const x = list.find((i) => i.id === id);
    const old = x.name;
    x.name = name;
    audit(`Ubah ${label.toLowerCase()}`, `${label} ${name}`, `${old} → ${name}`);
  } else {
    list.push({ id: uid(kind === 'dept' ? 'd' : 'p'), name, active: true });
    audit(`Tambah ${label.toLowerCase()}`, `${label} ${name}`, '-');
  }
  save();
}
export function toggleOrg(kind, id) {
  guard('org.manage');
  const list = kind === 'dept' ? db().departments : db().positions;
  const x = list.find((i) => i.id === id);
  const key = kind === 'dept' ? 'deptId' : 'posId';
  const n = db().employees.filter((e) => e.active && e[key] === id).length;
  if (x.active && n) fail(`Masih ada ${n} karyawan aktif yang terhubung. Pindahkan terlebih dahulu.`);
  x.active = !x.active;
  audit(x.active ? 'Aktifkan data organisasi' : 'Nonaktifkan data organisasi', x.name, '-');
  save();
}

/* ---------- Manajemen absensi (admin) ---------- */
export function adminCorrect(id, d) {
  guard('attendance.manage');
  const rec = db().attendance.find((a) => a.id === id);
  if (!rec) fail('Data absensi tidak ditemukan.');
  const reason = String(d.reason || '').trim();
  if (reason.length < 5) fail('Alasan koreksi wajib diisi (minimal 5 karakter).');
  const inAt = d.inTime ? atTime(rec.date, toMin(d.inTime)) : rec.checkIn?.at;
  const outAt = d.clearOut === 'on' ? null : d.outTime ? atTime(rec.date, toMin(d.outTime)) : rec.checkOut?.at;
  if (!inAt) fail('Jam check-in wajib diisi.');
  if (outAt && new Date(outAt) <= new Date(inAt)) fail('Jam check-out harus setelah jam check-in.');
  // Jam lembur: selesai lebih kecil dari mulai berarti lewat tengah malam.
  let otS = rec.otStart?.at || null, otE = rec.otEnd?.at || null;
  if (d.clearOt === 'on') { otS = null; otE = null; }
  else {
    if (d.otStartTime) otS = atTime(rec.date, toMin(d.otStartTime));
    if (d.otEndTime) otE = atTime(rec.date, toMin(d.otEndTime) + (d.otStartTime && toMin(d.otEndTime) <= toMin(d.otStartTime) ? 1440 : 0));
    if (otE && !otS) fail('Isi jam mulai lembur.');
    if (otS && !outAt) fail('Lembur hanya bisa dicatat setelah ada jam check-out.');
    if (otS && new Date(otS) < new Date(outAt)) fail('Jam mulai lembur harus setelah jam check-out.');
    if (otS && otE && new Date(otE) <= new Date(otS)) fail('Jam selesai lembur harus setelah jam mulai lembur.');
  }
  const before = snapAtt(rec);
  if (d.inTime && inAt !== rec.checkIn?.at) rec.checkIn = { ...rec.checkIn, at: inAt, manual: true };
  if (!outAt) rec.checkOut = null;
  else if (outAt !== rec.checkOut?.at) rec.checkOut = { ...(rec.checkOut || { lat: null, lng: null, accuracy: null, locationId: rec.checkIn.locationId, distance: null, valid: null }), at: outAt, manual: true };
  const blank = { lat: null, lng: null, accuracy: null, locationId: rec.checkIn.locationId, distance: null, valid: null };
  if (!otS) { rec.otStart = null; rec.otEnd = null; }
  else {
    if (otS !== rec.otStart?.at) rec.otStart = { ...(rec.otStart || blank), at: otS, manual: true };
    if (!otE) rec.otEnd = null;
    else if (otE !== rec.otEnd?.at) rec.otEnd = { ...(rec.otEnd || blank), at: otE, manual: true };
  }
  recomputeStatus(rec);
  rec.corrected = true;
  if (d.verify === 'on') rec.review = false;
  if (String(d.internalNote || '').trim()) rec.internalNote = d.internalNote.trim();
  audit('Koreksi absensi (admin)', `Absensi ${empName(rec.employeeId)} ${dDate(rec.date)}`, reason, { ref: rec.id, before, after: snapAtt(rec) });
  notify(rec.employeeId, `Data absensi ${dDate(rec.date)} dikoreksi admin: ${reason}`);
  save();
}
export function adminAddAttendance(d) {
  guard('attendance.manage');
  const e = emp(d.employeeId);
  if (!e) fail('Pilih karyawan.');
  if (!d.date || d.date > ymd()) fail('Tanggal tidak valid.');
  if (recOf(e.id, d.date)) fail('Karyawan sudah memiliki data absensi pada tanggal tersebut. Gunakan koreksi.');
  if (!d.inTime) fail('Jam check-in wajib diisi.');
  const reason = String(d.reason || '').trim();
  if (reason.length < 5) fail('Alasan wajib diisi (minimal 5 karakter).');
  const inAt = atTime(d.date, toMin(d.inTime));
  const outAt = d.outTime ? atTime(d.date, toMin(d.outTime)) : null;
  if (outAt && new Date(outAt) <= new Date(inAt)) fail('Jam check-out harus setelah jam check-in.');
  const base = { lat: null, lng: null, accuracy: null, locationId: e.locationIds[0], distance: null, valid: null, manual: true };
  const rec = { id: uid('a'), employeeId: e.id, date: d.date, shiftId: e.shiftId, checkIn: { ...base, at: inAt }, checkOut: outAt ? { ...base, at: outAt } : null, status: 'Hadir', lateMin: 0, review: false, corrected: true, note: '' };
  recomputeStatus(rec);
  db().attendance.push(rec);
  audit('Tambah absensi manual', `Absensi ${e.name} ${dDate(d.date)}`, reason, { ref: rec.id, before: null, after: snapAtt(rec) });
  notify(e.id, `Admin menambahkan data absensi ${dDate(d.date)}: ${reason}`);
  save();
}

/* ---------- Lokasi ---------- */
export function saveLocation(d, fd, id) {
  guard('location.manage');
  const v = { name: String(d.name || '').trim(), address: String(d.address || '').trim(), lat: parseFloat(d.lat), lng: parseFloat(d.lng), radius: Number(d.radius), active: d.active === 'on' };
  if (v.name.length < 3) fail('Nama lokasi minimal 3 karakter.');
  if (db().locations.some((l) => l.name.toLowerCase() === v.name.toLowerCase() && l.id !== id)) fail('Nama lokasi sudah digunakan.');
  if (!isFinite(v.lat) || v.lat < -90 || v.lat > 90) fail('Latitude harus antara -90 dan 90.');
  if (!isFinite(v.lng) || v.lng < -180 || v.lng > 180) fail('Longitude harus antara -180 dan 180.');
  if (!Number.isInteger(v.radius) || v.radius < 10 || v.radius > 5000) fail('Radius harus bilangan bulat 10–5000 meter.');
  v.lat = +v.lat.toFixed(6); v.lng = +v.lng.toFixed(6);
  let l;
  if (id) {
    l = loc(id);
    const before = { ...l };
    Object.assign(l, v);
    audit('Ubah lokasi absensi', `Lokasi ${l.name}`, `Radius ${before.radius} → ${l.radius} m; koordinat ${before.lat},${before.lng} → ${l.lat},${l.lng}`, { before: pick(before, Object.keys(v)), after: v });
  } else {
    l = { id: uid('l'), ...v };
    db().locations.push(l);
    audit('Tambah lokasi absensi', `Lokasi ${l.name}`, `${l.lat}, ${l.lng} · radius ${l.radius} m`);
  }
  // Akses: semua karyawan, per departemen, atau pilih manual (dengan pencarian).
  const mode = ['all', 'dept', 'pick'].includes(d.accessMode) ? d.accessMode : 'pick';
  const depts = mode === 'dept' ? fd.getAll('depts').filter((x) => dept(x)) : [];
  if (mode === 'dept' && !depts.length) fail('Pilih minimal satu departemen.');
  l.access = { mode, depts };
  const allowed = new Set(mode === 'pick' ? fd.getAll('empIds') : db().employees.filter((e) => locRuleMatch(l, e)).map((e) => e.id));
  db().employees.forEach((e) => {
    const has = e.locationIds.includes(l.id);
    if (allowed.has(e.id) && !has) e.locationIds.push(l.id);
    if (!allowed.has(e.id) && has) e.locationIds = e.locationIds.filter((x) => x !== l.id);
  });
  save();
}
/** Lokasi dengan aturan otomatis (semua / departemen) yang berlaku untuk karyawan ini. */
export function locRuleMatch(l, e) {
  const a = l.access;
  return !!a && (a.mode === 'all' || (a.mode === 'dept' && a.depts.includes(e.deptId)));
}
export function toggleLocation(id) {
  guard('location.manage');
  const l = loc(id);
  l.active = !l.active;
  audit(l.active ? 'Aktifkan lokasi' : 'Nonaktifkan lokasi', `Lokasi ${l.name}`, '-');
  save();
}

/* ---------- Jadwal & shift ---------- */
const TIME_RE = /^\d{2}:\d{2}$/;
export function saveShift(d, fd, id) {
  guard('shift.manage');
  const v = {
    name: String(d.name || '').trim(), start: d.start, end: d.end, open: d.open, close: d.close,
    tolerance: Number(d.tolerance), earlyTol: Number(d.earlyTol || 0), breakTol: Number(d.breakTol || 0), breakMin: Number(d.breakMin || 0), breakStart: '', breakEnd: '', days: [0, 1, 2, 3, 4, 5, 6], active: d.active === 'on',
  };
  if (v.name.length < 2) fail('Nama shift wajib diisi.');
  if (![v.start, v.end, v.open, v.close].every((t) => TIME_RE.test(t || ''))) fail('Semua jam wajib diisi.');
  if (toMin(v.end) <= toMin(v.start)) fail('Jam selesai harus setelah jam mulai (shift lintas tengah malam belum didukung).');
  if (!(toMin(v.open) <= toMin(v.start) && toMin(v.start) <= toMin(v.close))) fail('Jam mulai kerja harus berada di antara batas awal dan batas akhir check-in.');
  if (!(v.tolerance >= 0 && v.tolerance <= 240)) fail('Toleransi keterlambatan 0–240 menit.');
  if (!(v.earlyTol >= 0 && v.earlyTol <= 240)) fail('Toleransi pulang cepat 0–240 menit.');
  if (!(v.breakTol >= 0 && v.breakTol <= 120)) fail('Toleransi istirahat 0–120 menit.');
  // Istirahat tanpa jam tetap: karyawan bebas memilih kapan, asal tidak melebihi durasi ini.
  if (!(Number.isInteger(v.breakMin) && v.breakMin >= 0 && v.breakMin <= 180)) fail('Durasi istirahat 0–180 menit (0 = tanpa istirahat).');
  if (id) {
    const s = shift(id);
    const before = { ...s };
    Object.assign(s, v);
    audit('Ubah shift', `Shift ${s.name}`, `${before.start}–${before.end} → ${s.start}–${s.end}`, { before: pick(before, Object.keys(v)), after: v });
  } else {
    db().shifts.push({ id: uid('s'), ...v });
    audit('Tambah shift', `Shift ${v.name}`, `${v.start}–${v.end}`);
  }
  save();
}
export function toggleShift(id) {
  guard('shift.manage');
  const s = shift(id);
  const n = db().employees.filter((e) => e.active && e.shiftId === id).length;
  if (s.active && n) fail(`Shift masih dipakai ${n} karyawan aktif.`);
  s.active = !s.active;
  audit(s.active ? 'Aktifkan shift' : 'Nonaktifkan shift', `Shift ${s.name}`, '-');
  save();
}
export function assignShift(empId, shiftId) {
  guard('shift.manage');
  const e = emp(empId), s = shift(shiftId);
  if (!e || !s) fail('Data tidak valid.');
  const old = shift(e.shiftId)?.name || '—';
  e.shiftId = shiftId;
  audit('Penugasan shift', `Karyawan ${e.name}`, `${old} → ${s.name}`);
  notify(e.id, `Jadwal kerja Anda diubah menjadi shift ${s.name} (${s.start}–${s.end}).`);
  save();
}
export function saveOffDays(d, fd) {
  guard('shift.manage');
  const v = {
    offMode: d.offMode === 'bergilir' ? 'bergilir' : 'serentak',
    offDays: fd.getAll('offDays').map(Number).filter((x) => x >= 0 && x <= 6).sort(),
    offPerWeek: Number(d.offPerWeek || db().settings.offPerWeek || 1),
  };
  if (v.offMode === 'serentak') {
    if (!v.offDays.length) fail('Pilih minimal satu hari libur.');
    if (v.offDays.length > 3) fail('Hari libur serentak maksimal 3 hari.');
  } else {
    v.offDays = db().settings.offDays || [0];
    if (!(Number.isInteger(v.offPerWeek) && v.offPerWeek >= 1 && v.offPerWeek <= 3)) fail('Jatah libur bergilir 1–3 hari per minggu.');
  }
  const S = db().settings;
  const before = pick(S, Object.keys(v));
  Object.assign(S, v);
  audit('Ubah hari libur mingguan', 'Jadwal kerja', v.offMode === 'serentak' ? 'Serentak' : `Bergilir ${v.offPerWeek} hari/minggu`, { before, after: v });
  save();
}
export function addHoliday(date, name) {
  guard('shift.manage');
  name = String(name || '').trim();
  if (!date) fail('Tanggal wajib diisi.');
  if (name.length < 3) fail('Keterangan libur minimal 3 karakter.');
  if (db().holidays.some((h) => h.date === date)) fail('Tanggal tersebut sudah terdaftar sebagai hari libur.');
  db().holidays.push({ id: uid('h'), date, name });
  db().holidays.sort((a, b) => a.date.localeCompare(b.date));
  audit('Tambah hari libur', `Libur ${dDate(date)}`, name);
  save();
}

/* ---------- Penggajian ---------- */
const getPeriod = (id) => db().payroll.find((p) => p.id === id) || fail('Periode tidak ditemukan.');
export function createPeriod(period, payDate) {
  guard('payroll.manage');
  if (!/^\d{4}-\d{2}$/.test(period || '')) fail('Pilih bulan periode.');
  if (db().payroll.some((p) => p.period === period)) fail('Periode tersebut sudah ada.');
  if (!payDate) fail('Tanggal pembayaran wajib diisi.');
  const p = {
    id: uid('pay'), period, status: 'Draft', payDate, createdAt: nowIso(),
    records: db().employees.filter((e) => e.active).map((e) => calcRecord(e, period)),
    history: [{ at: nowIso(), by: actorName(), action: 'Dibuat', note: '' }],
  };
  db().payroll.push(p);
  audit('Buat periode penggajian', `Penggajian ${monthName(period)}`, `${p.records.length} karyawan`);
  save();
  return p;
}
export function recalcPeriod(id) {
  guard('payroll.manage');
  const p = getPeriod(id);
  if (p.status !== 'Draft') fail('Perhitungan ulang hanya pada status Draft.');
  p.records = p.records.map((old) => {
    const e = emp(old.employeeId);
    const r = calcRecord(e, p.period);
    r.bonus = old.bonus; r.adjust = old.adjust; r.adjustNote = old.adjustNote;
    return recalc(r);
  });
  audit('Hitung ulang penggajian', `Penggajian ${monthName(p.period)}`, 'Data kehadiran & komponen terbaru');
  save();
}
const PAY_FLOW = { Draft: ['Dalam Pemeriksaan'], 'Dalam Pemeriksaan': ['Draft', 'Disetujui'], Disetujui: ['Diterbitkan'], Diterbitkan: ['Dibayar'], Dibayar: [] };
export function setPayStatus(id, to) {
  guard('payroll.manage');
  const p = getPeriod(id);
  if (!PAY_FLOW[p.status].includes(to)) fail(`Status tidak dapat diubah dari ${p.status} ke ${to}.`);
  const from = p.status;
  p.status = to;
  p.history.push({ at: nowIso(), by: actorName(), action: to, note: '' });
  if (to === 'Diterbitkan') {
    p.records.forEach((r) => notify(r.employeeId, `Slip gaji ${monthName(p.period)} telah diterbitkan.`));
    audit('Penerbitan slip gaji', `Penggajian ${monthName(p.period)}`, `${p.records.length} slip diterbitkan`);
  } else {
    audit('Ubah status penggajian', `Penggajian ${monthName(p.period)}`, `${from} → ${to}`);
  }
  save();
}
export function editPayRecord(periodId, empId, d) {
  guard('payroll.manage');
  const p = getPeriod(periodId);
  if (!['Draft', 'Dalam Pemeriksaan'].includes(p.status)) fail('Data penggajian sudah dikunci.');
  const r = p.records.find((x) => x.employeeId === empId);
  const bonus = Number(d.bonus || 0), adjust = Number(d.adjust || 0), note = String(d.adjustNote || '').trim();
  if (!(bonus >= 0)) fail('Bonus tidak valid.');
  if (!isFinite(adjust)) fail('Penyesuaian tidak valid.');
  if ((bonus !== r.bonus || adjust !== r.adjust) && note.length < 5) fail('Alasan penyesuaian wajib diisi (minimal 5 karakter).');
  const before = { bonus: r.bonus, adjust: r.adjust, net: r.net };
  Object.assign(r, { bonus, adjust, adjustNote: note });
  recalc(r);
  audit('Penyesuaian gaji', `Gaji ${empName(empId)} ${monthName(p.period)}`, note || '-', { before, after: { bonus: r.bonus, adjust: r.adjust, net: r.net } });
  save();
}
export function savePayrollSettings(d) {
  guard('payroll.manage');
  const v = {
    lateFine: Number(d.lateFine), bpjsRate: Number(d.bpjsRate), taxRate: Number(d.taxRate), overtimeRate: d.otMode === 'nominal' ? Number(db().settings.overtimeRate || 1.5) : Number(d.overtimeRate),
    dayHours: Number(d.dayHours), monthDays: Number(d.monthDays), otMaxH: Number(d.otMaxH), otMinM: Number(d.otMinM),
    otMode: d.otMode === 'nominal' ? 'nominal' : 'kali',
    otPay: d.otMode === 'nominal' ? Number(d.otPay) : Number(db().settings.otPay || 0),
    lateMode: d.lateMode === 'blok' ? 'blok' : 'kejadian', lateBlock: d.lateMode === 'blok' ? Number(d.lateBlock) : Number(db().settings.lateBlock || 15),
  };
  if (!(v.lateFine >= 0)) fail('Denda keterlambatan tidak valid.');
  if (!(Number.isInteger(v.lateBlock) && v.lateBlock >= 1 && v.lateBlock <= 120)) fail('Kelipatan menit denda 1–120 menit.');
  if (!(v.bpjsRate >= 0 && v.bpjsRate <= 20)) fail('Tarif BPJS 0–20%.');
  if (!(v.taxRate >= 0 && v.taxRate <= 35)) fail('Tarif pajak 0–35%.');
  if (!(v.overtimeRate >= 1 && v.overtimeRate <= 4)) fail('Pengali lembur 1–4.');
  if (v.otMode === 'nominal' && !(v.otPay > 0)) fail('Isi upah lembur per jam (Rp).');
  if (!(v.dayHours >= 1 && v.dayHours <= 24)) fail('Jam kerja per hari 1–24 jam.');
  if (!(Number.isInteger(v.monthDays) && v.monthDays >= 1 && v.monthDays <= 31)) fail('Hari kerja per bulan 1–31 hari.');
  // Pembagi upah/jam ditentukan perusahaan: jam kerja per hari × hari kerja per bulan.
  v.monthHours = Math.round(v.dayHours * v.monthDays * 100) / 100;
  if (!(v.otMaxH >= 1 && v.otMaxH <= 12)) fail('Maksimal lembur per hari 1–12 jam.');
  if (!(v.otMinM >= 0 && v.otMinM <= 240)) fail('Minimal lembur 0–240 menit.');
  const S = db().settings;
  const before = pick(S, Object.keys(v));
  Object.assign(S, v);
  audit('Perubahan komponen gaji', 'Komponen gaji', 'Tarif komponen diperbarui', { before, after: v });
  save();
}

/* ---------- Pengumuman ---------- */
export function saveAnnouncement(d) {
  guard('announcement.manage');
  const title = String(d.title || '').trim(), body = String(d.body || '').trim(), target = d.target || 'all';
  if (title.length < 3) fail('Judul minimal 3 karakter.');
  if (body.length < 5) fail('Isi pengumuman minimal 5 karakter.');
  if (target !== 'all' && !dept(target)) fail('Target tidak valid.');
  db().announcements.push({ id: uid('an'), title, body, target, createdAt: nowIso(), by: actorName() });
  db().employees.filter((e) => e.active && (target === 'all' || e.deptId === target)).forEach((e) => notify(e.id, `Pengumuman baru: ${title}`));
  audit('Buat pengumuman', `Pengumuman ${title}`, target === 'all' ? 'Semua karyawan' : dept(target).name);
  save();
}

/* ---------- Format ID karyawan ---------- */
export const NIK_DEFAULT = { prefix: 'KRY-', digits: 3 };
export const nikFormat = (S = db().settings) => ({
  prefix: S.nikPrefix ?? NIK_DEFAULT.prefix,
  digits: Number(S.nikDigits) || NIK_DEFAULT.digits,
});
/** ID karyawan berikutnya: awalan + nomor urut terbesar yang sudah memakai awalan itu + 1. */
export function nextNik(f = nikFormat()) {
  const p = f.prefix.toLowerCase();
  const nums = db().employees
    .filter((e) => e.nik && e.nik.toLowerCase().startsWith(p))
    .map((e) => (/^\d+$/.test(e.nik.slice(p.length)) ? parseInt(e.nik.slice(p.length), 10) : 0));
  return f.prefix + String(Math.max(0, ...nums) + 1).padStart(f.digits, '0');
}

/**
 * Ubah ID semua karyawan ke format baru (dijalankan server dalam satu transaksi).
 * apply = false: hanya pratinjau [{ emp_id, name, old_nik, new_nik }].
 */
export async function renumberNiks(prefix, digits, apply = false) {
  guard('settings.manage');
  guard('employee.manage');
  if (apply) await settle();
  const { data, error } = await sb.rpc('renumber_niks', { prefix: String(prefix || '').trim(), digits: Number(digits), apply });
  if (error) fail(error.message || 'Gagal mengubah ID karyawan.');
  if (apply) await loadAll();
  return data;
}

/* ---------- Pengaturan sistem ---------- */
export function saveSettings(d) {
  guard('settings.manage');
  const v = {
    company: String(d.company || '').trim(), appName: String(d.appName || '').trim(), tz: d.tz,
    accuracyLimit: Number(d.accuracyLimit), leaveQuota: Number(d.leaveQuota),
    nikPrefix: String(d.nikPrefix ?? '').trim(), nikDigits: Number(d.nikDigits),
    checkoutInRadius: d.checkoutInRadius === 'on', demoMode: d.demoMode === 'on', selfieRequired: d.selfieRequired === 'on',
  };
  if (v.appName.length < 2) fail('Nama aplikasi wajib diisi.');
  if (!['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'].includes(v.tz)) fail('Zona waktu tidak valid.');
  if (!(v.accuracyLimit >= 10 && v.accuracyLimit <= 1000)) fail('Batas akurasi GPS 10–1000 meter.');
  if (!(v.leaveQuota >= 0 && v.leaveQuota <= 60)) fail('Kuota cuti 0–60 hari.');
  if (!/^[A-Za-z0-9./_-]{0,12}$/.test(v.nikPrefix)) fail('Awalan ID karyawan maksimal 12 karakter: huruf, angka, atau tanda - . / _');
  if (!(Number.isInteger(v.nikDigits) && v.nikDigits >= 1 && v.nikDigits <= 8)) fail('Jumlah digit nomor ID 1–8.');
  const S = db().settings;
  const changed = Object.keys(v).filter((k) => S[k] !== v[k]);
  const before = pick(S, changed);
  Object.assign(S, v);
  setTZ(S.tz);
  audit('Ubah pengaturan', 'Pengaturan sistem', changed.length ? changed.join(', ') : 'Tidak ada perubahan', { before, after: pick(S, changed) });
  save();
}
export function setTheme(name) {
  guard('settings.manage');
  const S = db().settings;
  if (S.theme === name) return;
  audit('Ubah tema', 'Pengaturan sistem', `${S.theme || '-'} → ${name}`);
  S.theme = name;
  save();
}

/* ---------- WhatsApp ---------- */
export function saveWASettings(d, fd) {
  guard('settings.manage');
  const W = db().settings.wa;
  const sender = String(d.sender || '').trim();
  if (sender && !normalizePhone(sender)) fail('Nomor WhatsApp perusahaan tidak valid. Contoh: 0812-3456-7890.');
  const templates = {};
  for (const [k, label] of WA_EVENTS) {
    const t = String(d['tpl_' + k] || '').trim();
    if (t.length < 10) fail(`Template "${label}" terlalu pendek.`);
    if (t.length > 1000) fail(`Template "${label}" maksimal 1000 karakter.`);
    templates[k] = t;
  }
  const events = Object.fromEntries(WA_EVENTS.map(([k]) => [k, fd.getAll('events').includes(k)]));
  Object.assign(W, { enabled: d.enabled === 'on', sender: normalizePhone(sender), events, templates });
  delete W.endpoint;
  audit('Ubah pengaturan WhatsApp', 'WhatsApp', `${W.enabled ? 'aktif' : 'nonaktif'} · ${Object.keys(events).filter((k) => events[k]).join(', ') || 'tanpa kejadian'}`);
  save();
}
export function resetWATemplate(key) {
  guard('settings.manage');
  db().settings.wa.templates[key] = WA_TEMPLATES[key];
  save();
}
export const WA_PROVIDERS = { watzap: 'Watzap', fonnte: 'Fonnte' };
/** Hubungkan penyedia WhatsApp: kunci diperiksa ke penyedia dulu, lalu disimpan di server (tidak di browser).
 *  Watzap butuh API key + number key; Fonnte cukup token perangkat. */
export async function connectWA(provider, apiKey, numberKey) {
  guard('settings.manage');
  if (!WA_PROVIDERS[provider]) fail('Pilih penyedia WhatsApp.');
  const name = WA_PROVIDERS[provider];
  const api_key = String(apiKey || '').trim(), number_key = provider === 'watzap' ? String(numberKey || '').trim() : '';
  if (!api_key) fail(provider === 'fonnte' ? 'Token Fonnte wajib diisi.' : 'API key Watzap wajib diisi.');
  if (provider === 'watzap' && !number_key) fail('Number key Watzap wajib diisi.');
  if (/\s/.test(api_key + number_key)) fail('Kunci tidak boleh mengandung spasi.');
  const r = await callFn('wa-send', { action: 'check', provider, api_key, number_key }, `Gagal memeriksa kunci ${name}. Coba lagi.`);
  if (!r?.ok) fail(r?.error || `Kunci ${name} ditolak.`);
  await settle();
  const { error } = await sb.rpc('wa_secret_set', { provider, api_key, number_key });
  if (error) fail(error.message || `Gagal menyimpan kunci ${name}.`);
  await loadAll();
}
export async function disconnectWA() {
  guard('settings.manage');
  await settle();
  const { error } = await sb.rpc('wa_secret_clear');
  if (error) fail(error.message || 'Gagal memutuskan WhatsApp.');
  await loadAll();
}
/** Kirim pesan uji langsung lewat Watzap. Tidak masuk kotak keluar. */
export async function testWA(phone) {
  guard('settings.manage');
  if (!normalizePhone(phone)) fail('Nomor tujuan tidak valid.');
  if (!db().settings.wa?.connected) fail('Hubungkan Watzap atau Fonnte dulu.');
  const r = await callFn('wa-send', { action: 'test', phone }, 'Gagal mengirim pesan uji. Coba lagi.');
  if (!r?.ok) fail(r?.error || 'Pesan uji gagal dikirim.');
  audit('Uji WhatsApp', 'WhatsApp', phone);
  save();
}
export function markWASent(id) {
  guard('settings.manage');
  const m = (db().waOutbox || []).find((x) => x.id === id);
  if (!m) fail('Pesan tidak ditemukan.');
  m.status = 'Terkirim manual';
  save();
}
export function clearWAOutbox() {
  guard('settings.manage');
  db().waOutbox = [];
  audit('Kosongkan kotak keluar WhatsApp', 'WhatsApp', '-');
  save();
}

export function togglePerm(role, perm) {
  guard('settings.manage');
  if (role === 'superadmin') fail('Permission Super Admin tidak dapat diubah.');
  if (!ROLES.includes(role)) fail('Role tidak valid.');
  const list = db().rolePerms[role];
  const has = list.includes(perm);
  db().rolePerms[role] = has ? list.filter((p) => p !== perm) : [...list, perm];
  audit('Ubah permission', `Role ${role}`, `${has ? 'Cabut' : 'Beri'} ${perm}`);
  save();
}
export function setUserRole(userId, role, on) {
  guard('settings.manage');
  const u = db().users.find((x) => x.id === userId);
  if (!u) fail('Akun tidak ditemukan.');
  if (u.id === me().id && role === 'superadmin' && !on) fail('Anda tidak dapat mencabut role Super Admin dari akun sendiri.');
  if (role === 'employee' && !u.employeeId) fail('Akun ini tidak terhubung dengan data karyawan.');
  const before = u.roles.join(',');
  const next = on ? [...new Set([...u.roles, role])] : u.roles.filter((r) => r !== role);
  if (!next.length) fail('Akun harus memiliki minimal satu role.');
  u.roles = next;
  audit('Ubah role', `Akun ${u.username}`, `${before} → ${u.roles.join(',')}`);
  save();
}

/* ---------- Ekspor laporan ---------- */
export function reportData(F) {
  guard('report.view');
  const { from, to } = F;
  const emps = db().employees.filter((e) => (!F.dept || e.deptId === F.dept) && (!F.loc || e.locationIds.includes(F.loc)) && (!F.shift || e.shiftId === F.shift));
  const ids = new Set(emps.map((e) => e.id));
  const inRange = (d) => d >= from && d <= to;
  const reqs = (fn) => db().requests.filter((r) => ids.has(r.employeeId) && inRange(r.start) && fn(r));
  switch (F.type) {
    case 'kehadiran': {
      return {
        cols: ['ID', 'Nama', 'Departemen', 'Hari kerja', 'Hadir', 'Terlambat', 'Izin', 'Sakit', 'Cuti', 'Tidak hadir', 'Total jam kerja'],
        rows: emps.map((e) => {
          const s = empStats(e, from, to);
          return [e.nik, e.name, dept(e.deptId)?.name, s.wd, s.present, s.late, s.izin, s.sakit, s.cuti, s.absent, (s.workMin / 60).toFixed(1)];
        }),
      };
    }
    case 'terlambat':
      return {
        cols: ['Tanggal', 'ID', 'Nama', 'Departemen', 'Jam masuk', 'Terlambat (menit)', 'Lokasi'],
        rows: db().attendance.filter((a) => ids.has(a.employeeId) && inRange(a.date) && a.status === 'Terlambat' && (!F.loc || a.checkIn.locationId === F.loc))
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((a) => { const e = emp(a.employeeId); return [a.date, e.nik, e.name, dept(e.deptId)?.name, hm(a.checkIn.at), a.lateMin, loc(a.checkIn.locationId)?.name || '—']; }),
      };
    case 'pengajuan':
      return {
        cols: ['Dibuat', 'Nama', 'Jenis', 'Mulai', 'Selesai', 'Alasan', 'Status', 'Diputuskan oleh'],
        rows: reqs(() => true).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => {
          const dec = [...r.history].reverse().find((h) => ['Disetujui', 'Ditolak', 'Perlu Revisi'].includes(h.action));
          return [r.createdAt.slice(0, 10), empName(r.employeeId), r.type, r.start, r.end, r.reason, r.status, dec ? dec.by : '—'];
        }),
      };
    case 'lembur':
      return {
        cols: ['Tanggal', 'Nama', 'Jadwal pulang', 'Mulai lembur', 'Selesai lembur', 'Durasi lembur (jam)'],
        rows: db().attendance
          .filter((a) => ids.has(a.employeeId) && inRange(a.date) && otMinOf(a, emp(a.employeeId)) > 0)
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((a) => [a.date, empName(a.employeeId), shift(a.shiftId)?.end || '—', a.otStart ? hm(a.otStart.at) : '—', a.otEnd ? hm(a.otEnd.at) : '—', (otMinOf(a, emp(a.employeeId)) / 60).toFixed(1)]),
      };
    case 'koreksi':
      return {
        cols: ['Tanggal absensi', 'Nama', 'Sumber', 'Detail', 'Alasan', 'Status'],
        rows: [
          ...reqs((r) => r.type === 'Koreksi Absensi').map((r) => [r.start, empName(r.employeeId), 'Pengajuan karyawan', `${r.correction.kind} → ${r.correction.time}`, r.reason, r.status]),
          ...db().audit.filter((a) => ['Koreksi absensi (admin)', 'Tambah absensi manual'].includes(a.action)).map((a) => {
            const rec = db().attendance.find((x) => x.id === a.ref);
            return rec && ids.has(rec.employeeId) && inRange(rec.date) ? [rec.date, empName(rec.employeeId), `Admin (${a.actor})`, a.action, a.summary, 'Diterapkan'] : null;
          }).filter(Boolean),
        ],
      };
    case 'gaji': {
      guard('payroll.manage');
      const rows = [];
      db().payroll.filter((p) => p.period >= from.slice(0, 7) && p.period <= to.slice(0, 7)).forEach((p) => p.records.filter((r) => ids.has(r.employeeId)).forEach((r) => {
        const e = emp(r.employeeId);
        rows.push([p.period, e.nik, e.name, r.gross, r.totalDed, r.net, p.status]);
      }));
      return { cols: ['Periode', 'ID', 'Nama', 'Total pendapatan', 'Total potongan', 'Gaji bersih', 'Status'], rows };
    }
    default:
      return { cols: [], rows: [] };
  }
}

/* ---------- Tempat Sampah (khusus Super Admin) ----------
 * Hapus = pindah ke Tempat Sampah. Data bisa dipulihkan, atau dihapus permanen dari Tempat Sampah.
 * Server (RPC trash_move/trash_restore/trash_purge) memeriksa ulang bahwa pemanggil Super Admin. */
export const TRASH_KIND = {
  employees: 'Karyawan', departments: 'Departemen', positions: 'Jabatan', shifts: 'Shift', locations: 'Lokasi absensi',
  holidays: 'Hari libur', announcements: 'Pengumuman', payroll: 'Periode penggajian',
};
export function trashLabel(t) {
  const o = t.item;
  if (t.kind === 'payroll') return 'Penggajian ' + monthName(o.period);
  if (t.kind === 'announcements') return o.title;
  if (t.kind === 'holidays') return `${o.name} (${dDate(o.date)})`;
  if (t.kind === 'employees') return `${o.name} · ${o.nik}`;
  return o.name;
}
async function trashRpc(fn, kind, id, fallback) {
  if (!isSuper()) fail('Hanya Super Admin yang dapat menghapus atau memulihkan data.');
  await settle();
  const { error } = await sb.rpc(fn, { kind, item: id });
  if (error) fail(error.message || fallback);
  await loadAll();
}
export const trashItem = (kind, id) => trashRpc('trash_move', kind, id, 'Gagal memindahkan ke Tempat Sampah.');
export const restoreItem = (kind, id) => trashRpc('trash_restore', kind, id, 'Gagal memulihkan data.');
export const purgeItem = (kind, id) => trashRpc('trash_purge', kind, id, 'Gagal menghapus permanen.');
