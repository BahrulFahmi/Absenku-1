// Aturan bisnis & perhitungan (dibaca oleh UI maupun lapisan api).
import { store } from './store.js';
import { ymd, toMin, hm, dow, addDays, daysBetween, monthRange, dur, minNow } from './utils.js';

const D = () => store.db;

export const REQ_TYPES = ['Izin', 'Sakit', 'Cuti', 'Lembur', 'Izin Keluar Kantor', 'Koreksi Absensi'];
export const LEAVE_TYPES = ['Izin', 'Sakit', 'Cuti'];
export const CORR_KINDS = ['Lupa check-in', 'Lupa check-out', 'Kesalahan jam check-in', 'Kesalahan jam check-out'];
export const PAY_STEPS = ['Draft', 'Dalam Pemeriksaan', 'Disetujui', 'Diterbitkan', 'Dibayar'];
export const EMP_STATUSES = ['Tetap', 'Kontrak', 'Magang', 'Paruh Waktu'];
export const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export const REQ_STATUSES = ['Menunggu Persetujuan', 'Disetujui', 'Ditolak', 'Perlu Revisi', 'Dibatalkan'];

export const BADGE = {
  Hadir: 'ok', 'Sudah Check-out': 'ok', Disetujui: 'ok', Dibayar: 'ok', Aktif: 'ok', 'Di dalam radius': 'ok', Terverifikasi: 'ok',
  Terlambat: 'warn', 'Menunggu Persetujuan': 'warn', 'Dalam Pemeriksaan': 'warn', 'Perlu Revisi': 'warn', 'Menunggu Verifikasi': 'warn', 'Perlu tinjauan': 'warn',
  'Tidak Hadir': 'bad', Ditolak: 'bad', 'Di luar radius': 'bad',
  Izin: 'info', Sakit: 'info', Cuti: 'info', Diterbitkan: 'info', 'Sudah Check-in': 'info', Lembur: 'info', Dikoreksi: 'info',
};

export const emp = (id) => D().employees.find((e) => e.id === id);
export const dept = (id) => D().departments.find((d) => d.id === id);
export const pos = (id) => D().positions.find((p) => p.id === id);
export const loc = (id) => D().locations.find((l) => l.id === id);
export const shift = (id) => D().shifts.find((s) => s.id === id);
export const empName = (id) => emp(id)?.name || '—';
export const deptName = (id) => dept(id)?.name || '—';
export const posName = (id) => pos(id)?.name || '—';
export const locName = (id) => loc(id)?.name || '—';

export const recOf = (eid, day) => D().attendance.find((a) => a.employeeId === eid && a.date === day);
export const leaveOn = (eid, day) => D().requests.find((r) => r.employeeId === eid && r.status === 'Disetujui' && LEAVE_TYPES.includes(r.type) && r.start <= day && r.end >= day);
export const isHoliday = (day) => D().holidays.find((h) => h.date === day);
export function isWorkday(e, day) {
  const sh = shift(e.shiftId);
  return !!sh && sh.days.includes(dow(day)) && !isHoliday(day);
}

// Status kehadiran per tanggal, mengikuti jadwal & aturan perusahaan.
export function dayStatus(e, day) {
  const r = recOf(e.id, day);
  if (r) return r.status;
  const lv = leaveOn(e.id, day);
  if (lv) return lv.type;
  if (!isWorkday(e, day)) return 'Libur';
  const t = ymd();
  if (day < t) return 'Tidak Hadir';
  if (day === t) {
    const sh = shift(e.shiftId);
    if (!D().settings.demoMode && minNow() > toMin(sh.close)) return 'Tidak Hadir';
    return 'Belum Absen';
  }
  return '—';
}

export const breakAllowed = (sh) => (sh && sh.breakStart && sh.breakEnd ? toMin(sh.breakEnd) - toMin(sh.breakStart) : 0);

// Menit istirahat yang dipotong dari jam kerja: istirahat aktual bila tercatat,
// jika tidak, istirahat terjadwal bila karyawan bekerja melewati jam istirahat.
export function breakTaken(r) {
  if (r.breakStart && r.breakEnd) return Math.max(0, Math.round((new Date(r.breakEnd) - new Date(r.breakStart)) / 60000));
  const sh = shift(r.shiftId);
  if (!sh || !sh.breakStart || !r.checkIn || !r.checkOut) return 0;
  const a = toMin(hm(r.checkIn.at)), b = toMin(hm(r.checkOut.at));
  return a <= toMin(sh.breakStart) && b >= toMin(sh.breakEnd) ? breakAllowed(sh) : 0;
}

// Durasi kerja bersih (dikurangi istirahat).
export function durMin(r) {
  if (!r || !r.checkIn || !r.checkOut) return null;
  return Math.max(0, Math.round((new Date(r.checkOut.at) - new Date(r.checkIn.at)) / 60000) - breakTaken(r));
}
export function workDur(r) {
  if (!r || !r.checkIn) return '—';
  if (!r.checkOut) {
    if (r.date < ymd()) return 'Tanpa check-out';
    return dur(Math.max(0, Math.round((Date.now() - new Date(r.checkIn.at)) / 60000))) + ' (berjalan)';
  }
  return dur(durMin(r));
}

export function recomputeStatus(rec) {
  const sh = shift(rec.shiftId) || shift(emp(rec.employeeId)?.shiftId);
  if (!sh || !rec.checkIn) return;
  const lm = toMin(hm(rec.checkIn.at)) - toMin(sh.start);
  const late = lm > sh.tolerance;
  rec.status = late ? 'Terlambat' : 'Hadir';
  rec.lateMin = late ? lm : 0;
}

// Rekap kehadiran karyawan pada rentang tanggal (dibatasi sampai hari ini).
export function empStats(e, from, to) {
  const today = ymd();
  const end = to < today ? to : today;
  const s = { wd: 0, present: 0, late: 0, lateMin: 0, izin: 0, sakit: 0, cuti: 0, absent: 0, workMin: 0 };
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const rec = recOf(e.id, d);
    if (rec) {
      s.present++;
      if (rec.status === 'Terlambat') { s.late++; s.lateMin += rec.lateMin || 0; }
      s.workMin += durMin(rec) || 0;
    }
    if (!isWorkday(e, d)) continue;
    s.wd++;
    if (rec) continue;
    const lv = leaveOn(e.id, d);
    if (lv) { if (lv.type === 'Izin') s.izin++; else if (lv.type === 'Sakit') s.sakit++; else s.cuti++; continue; }
    if (d < today) s.absent++;
  }
  return s;
}

export function leaveRemaining(e) {
  const year = ymd().slice(0, 4);
  const quota = e.leaveQuota ?? D().settings.leaveQuota;
  const used = D().requests
    .filter((r) => r.employeeId === e.id && r.type === 'Cuti' && ['Disetujui', 'Menunggu Persetujuan'].includes(r.status) && r.start.startsWith(year))
    .reduce((n, r) => n + daysBetween(r.start, r.end), 0);
  return Math.max(0, quota - used);
}

// Approver otomatis: atasan langsung, jika tidak ada → Admin/HR.
export function approverEmp(e) {
  const s = e.supervisorId && emp(e.supervisorId);
  if (s && s.active && s.id !== e.id) return s;
  return D().users
    .filter((u) => u.active !== false && u.roles.includes('admin') && u.employeeId && u.employeeId !== e.id)
    .map((u) => emp(u.employeeId))
    .find((x) => x && x.active) || null;
}

export const annsFor = (e) => D().announcements.filter((a) => a.target === 'all' || a.target === e.deptId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

export function mySlips(eid) {
  return D().payroll
    .filter((p) => ['Diterbitkan', 'Dibayar'].includes(p.status))
    .sort((a, b) => b.period.localeCompare(a.period))
    .map((p) => ({ p, r: p.records.find((r) => r.employeeId === eid) }))
    .filter((x) => x.r);
}

export function recalc(r) {
  const S = D().settings;
  r.gross = r.base + r.allowance + r.overtime + r.bonus + (r.adjust > 0 ? r.adjust : 0);
  r.tax = Math.round((r.gross * S.taxRate) / 100);
  r.totalDed = r.lateDed + r.absentDed + r.bpjs + r.tax + (r.adjust < 0 ? -r.adjust : 0);
  r.net = r.gross - r.totalDed;
  return r;
}

export function calcRecord(e, period) {
  const S = D().settings;
  const [from, to] = monthRange(period);
  const st = empStats(e, from, to);
  const otH = D().requests
    .filter((r) => r.employeeId === e.id && r.type === 'Lembur' && r.status === 'Disetujui' && r.start >= from && r.start <= to)
    .reduce((s, r) => s + Math.max(0, toMin(r.endTime) - toMin(r.startTime)) / 60, 0);
  return recalc({
    employeeId: e.id, base: e.base, allowance: e.allowance,
    overtimeHours: +otH.toFixed(2), overtime: Math.round(otH * (e.base / (S.monthHours || 173)) * S.overtimeRate),
    bonus: 0, lateCount: st.late, lateDed: st.late * S.lateFine,
    absentDays: st.absent, absentDed: Math.round((st.absent * e.base) / (S.monthDays || 22)),
    bpjs: Math.round((e.base * S.bpjsRate) / 100), adjust: 0, adjustNote: '',
    present: st.present, wd: st.wd,
  });
}
