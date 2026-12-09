// Aturan bisnis & perhitungan (dibaca oleh UI maupun lapisan api).
import { store } from './store.js';
import { ymd, toMin, hm, dow, addDays, daysBetween, monthRange, dur, minNow } from './utils.js';

const D = () => store.db;

// Lembur tidak diajukan: dicatat dengan tombol "Mulai lembur" & "Selesai lembur" setelah absen pulang (lihat otMinOf).
export const REQ_TYPES = ['Izin', 'Sakit', 'Cuti', 'Izin Keluar Kantor', 'Koreksi Absensi'];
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
// Hari libur mingguan diatur perusahaan (settings.offMode):
// 'serentak' = semua karyawan libur di hari yang sama (offDays, 0 = Minggu);
// 'bergilir' = hari pertama karyawan tidak absen dalam minggu itu (Senin–Minggu) dianggap hari liburnya,
//              sebanyak offPerWeek hari. Hari berikutnya yang tidak absen dihitung tidak hadir.
export const offMode = () => (D().settings.offMode === 'bergilir' ? 'bergilir' : 'serentak');
export function rotOffDays(e, day) {
  const S = D().settings, n = Math.max(1, Number(S.offPerWeek) || 1);
  const sh = shift(e.shiftId);
  const today = ymd();
  const mon = addDays(day, -((dow(day) + 6) % 7));
  const out = [];
  for (let i = 0; i < 7 && out.length < n; i++) {
    const d = addDays(mon, i);
    // Hanya hari yang sudah lewat (atau hari ini setelah batas check-in) yang bisa dipastikan libur.
    const settled = d < today || (d === today && sh && minNow() > toMin(sh.close));
    if (!settled) break;
    if (isHoliday(d) || recOf(e.id, d) || leaveOn(e.id, d)) continue;
    out.push(d);
  }
  return out;
}
export function isWorkday(e, day) {
  const sh = shift(e.shiftId);
  if (!sh || isHoliday(day)) return false;
  const S = D().settings;
  if (offMode() === 'bergilir') return !rotOffDays(e, day).includes(day);
  if (Array.isArray(S.offDays)) return !S.offDays.includes(dow(day));
  return sh.days.includes(dow(day)); // data lama: hari kerja per shift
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

// Durasi istirahat per hari (menit). Jamnya bebas dipilih karyawan; shift lama memakai selisih jam istirahatnya.
export const breakAllowed = (sh) => {
  if (!sh) return 0;
  if (sh.breakMin != null) return Number(sh.breakMin) || 0;
  return sh.breakStart && sh.breakEnd ? toMin(sh.breakEnd) - toMin(sh.breakStart) : 0;
};

// Menit istirahat yang dipotong dari jam kerja: istirahat aktual bila tercatat,
// jika tidak, durasi istirahat shift bila karyawan bekerja lebih dari 4 jam.
export function breakTaken(r) {
  if (r.breakStart && r.breakEnd) return Math.max(0, Math.round((new Date(r.breakEnd) - new Date(r.breakStart)) / 60000));
  if (!r.checkIn || !r.checkOut) return 0;
  const gross = Math.round((new Date(r.checkOut.at) - new Date(r.checkIn.at)) / 60000);
  return gross > 240 ? breakAllowed(shift(r.shiftId)) : 0;
}

// Menit lembur (tanpa pengajuan):
// hari kerja = "Mulai lembur" s.d. "Selesai lembur" setelah absen pulang, dibatasi minimal & maksimal lembur;
// hari libur = seluruh jam kerja bersih.
export function otMinOf(r, e) {
  if (!r || !r.checkIn || !r.checkOut) return 0;
  const S = D().settings;
  // Di hari libur, seluruh jam kerja hari itu dihitung lembur.
  const off = e && !isWorkday(e, r.date) ? durMin(r) || 0 : 0;
  // Selain itu, lembur hanya dari tombol "Mulai lembur" sampai "Selesai lembur" setelah absen pulang.
  if (!r.otStart?.at || !r.otEnd?.at) return off;
  const m = Math.max(0, Math.round((new Date(r.otEnd.at) - new Date(r.otStart.at)) / 60000));
  if (m < (S.otMinM ?? 30)) return off;
  return off + Math.min(m, (S.otMaxH ?? 4) * 60);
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
  const block = Math.max(1, Number(D().settings.lateBlock) || 15);
  const s = { wd: 0, present: 0, late: 0, lateMin: 0, lateBlocks: 0, izin: 0, sakit: 0, cuti: 0, absent: 0, workMin: 0, otMin: 0 };
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const rec = recOf(e.id, d);
    if (rec) {
      s.present++;
      if (rec.status === 'Terlambat') {
        s.late++; s.lateMin += rec.lateMin || 0;
        // Mode per blok: telat 1–15 menit = 1 blok, 16–30 menit = 2 blok, dst. (blok = settings.lateBlock).
        s.lateBlocks += Math.max(1, Math.ceil((rec.lateMin || 0) / block));
      }
      s.workMin += durMin(rec) || 0;
      s.otMin += otMinOf(rec, e);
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
  const otH = st.otMin / 60;
  return recalc({
    employeeId: e.id, base: e.base, allowance: e.allowance,
    overtimeHours: +otH.toFixed(2), otMode: S.otMode === 'nominal' ? 'nominal' : 'kali', otPay: Number(S.otPay) || 0,
    // Lembur: nominal tetap per jam (otPay) atau pengali × upah/jam (gaji pokok ÷ jam kerja per bulan).
    overtime: S.otMode === 'nominal' ? Math.round(otH * (Number(S.otPay) || 0))
      : Math.round(otH * (e.base / (S.monthHours || (S.dayHours || 8) * (S.monthDays || 22))) * S.overtimeRate),
    bonus: 0, lateCount: st.late, lateMin: st.lateMin,
    lateMode: S.lateMode === 'blok' ? 'blok' : 'kejadian', lateBlock: Math.max(1, Number(S.lateBlock) || 15), lateUnits: S.lateMode === 'blok' ? st.lateBlocks : st.late,
    lateDed: (S.lateMode === 'blok' ? st.lateBlocks : st.late) * S.lateFine,
    absentDays: st.absent, absentDed: Math.round((st.absent * e.base) / (S.monthDays || 22)),
    bpjs: Math.round((e.base * S.bpjsRate) / 100), adjust: 0, adjustNote: '',
    present: st.present, wd: st.wd,
  });
}
