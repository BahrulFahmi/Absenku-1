// Data demo awal. Dibuat ulang saat localStorage kosong atau lewat "Reset data demo".
import { store } from './store.js';
import { setTZ, ymd, addDays, toMin, dow, atTime, haversine, uid, prevMonth } from './utils.js';
import { shift, loc, calcRecord, isHoliday } from './domain.js';
import { DEFAULT_PERMS } from './rbac.js';
import { WA_TEMPLATES } from './wa.js';

export function seed() {
  setTZ('Asia/Makassar');
  let rs = 20261204;
  const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
  const today = ymd();
  const ago = (d, h = 0) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString();

  const S = {
    version: 3,
    settings: {
      company: '', appName: 'AbsenKu', tz: 'Asia/Makassar', theme: 'teduh',
      wa: {
        enabled: true, sender: '', connected: false, keyHint: '',
        events: { checkIn: true, checkOut: true, requestNew: true, requestDecision: true },
        templates: { ...WA_TEMPLATES },
      },
      checkoutInRadius: true, demoMode: true, selfieRequired: true, accuracyLimit: 100, leaveQuota: 12, sessionMin: 30,
      lateFine: 25000, lateMode: 'kejadian', lateBlock: 15, bpjsRate: 3, taxRate: 2, overtimeRate: 1.5, otMode: 'nominal', otPay: 10000, dayHours: 8, monthDays: 22, monthHours: 176, otMaxH: 4, otMinM: 30,
    },
    rolePerms: JSON.parse(JSON.stringify(DEFAULT_PERMS)),
    departments: [
      { id: 'd1', name: 'Operasional', active: true },
      { id: 'd2', name: 'Keuangan', active: true },
      { id: 'd3', name: 'Sumber Daya Manusia', active: true },
      { id: 'd4', name: 'Teknologi Informasi', active: true },
    ],
    positions: [
      { id: 'p1', name: 'Staf', active: true },
      { id: 'p2', name: 'Supervisor', active: true },
      { id: 'p3', name: 'Manajer', active: true },
      { id: 'p4', name: 'HR Officer', active: true },
    ],
    locations: [
      { id: 'l1', name: 'Kantor Pusat Makassar', address: 'Jl. Jend. Sudirman No. 10, Makassar', lat: -5.147665, lng: 119.432732, radius: 100, active: true },
      { id: 'l2', name: 'Gudang Tallo', address: 'Kawasan Pergudangan Tallo, Makassar', lat: -5.10898, lng: 119.44312, radius: 150, active: true },
    ],
    shifts: [
      { id: 's1', name: 'Reguler', start: '08:00', end: '17:00', open: '06:00', close: '12:00', tolerance: 15, earlyTol: 0, breakTol: 5, breakMin: 60, breakStart: '', breakEnd: '', days: [1, 2, 3, 4, 5], active: true },
      { id: 's2', name: 'Gudang Pagi', start: '07:00', end: '15:00', open: '05:30', close: '11:00', tolerance: 10, earlyTol: 0, breakTol: 5, breakMin: 30, breakStart: '', breakEnd: '', days: [1, 2, 3, 4, 5, 6], active: true },
      { id: 's3', name: 'Gudang Siang', start: '14:00', end: '22:00', open: '12:30', close: '18:00', tolerance: 10, earlyTol: 0, breakTol: 5, breakMin: 30, breakStart: '', breakEnd: '', days: [1, 2, 3, 4, 5, 6], active: true },
    ],
    holidays: [
      { id: 'h1', date: '2026-12-24', name: 'Cuti Bersama Natal' },
      { id: 'h2', date: '2026-12-25', name: 'Hari Raya Natal' },
      { id: 'h3', date: '2027-01-01', name: 'Tahun Baru Masehi' },
    ],
    employees: [], users: [], attendance: [], requests: [], payroll: [], announcements: [], notifications: [], audit: [], waOutbox: [],
  };
  store.db = S;

  const E = (id, nik, name, deptId, posId, sup, shiftId, locs, base, allowance, join, user, status = 'Tetap') => ({
    id, nik, name, email: `${user}@nusantara.co.id`, phone: '0812-4' + String(100000 + Math.floor(rnd() * 899999)),
    address: 'Makassar, Sulawesi Selatan', deptId, posId, supervisorId: sup, joinDate: join, empStatus: status, active: true,
    shiftId, locationIds: locs, base, allowance, bank: 'BRI •••• ' + String(1000 + Math.floor(rnd() * 8999)),
  });
  S.employees = [
    E('e5', 'KRY-005', 'Rudi Hartono', 'd1', 'p3', null, 's1', ['l1', 'l2'], 12000000, 2000000, '2019-03-11', 'rudi'),
    E('e1', 'KRY-001', 'Budi Santoso', 'd1', 'p1', 'e5', 's1', ['l1'], 5500000, 750000, '2023-02-01', 'budi'),
    E('e2', 'KRY-002', 'Siti Rahmawati', 'd2', 'p1', 'e5', 's1', ['l1'], 6000000, 800000, '2022-07-18', 'siti'),
    E('e3', 'KRY-003', 'Andi Pratama', 'd4', 'p2', 'e5', 's1', ['l1'], 8500000, 1200000, '2021-09-06', 'andi'),
    E('e4', 'KRY-004', 'Dewi Lestari', 'd2', 'p2', 'e5', 's1', ['l1'], 7500000, 1000000, '2020-11-02', 'dewi'),
    E('e6', 'KRY-006', 'Nur Aisyah', 'd1', 'p1', 'e5', 's2', ['l2'], 5000000, 700000, '2024-01-15', 'nur', 'Kontrak'),
    E('e7', 'KRY-007', 'Rina Wulandari', 'd3', 'p4', null, 's1', ['l1'], 9000000, 1500000, '2020-05-04', 'rina'),
  ];
  // Catatan: kata sandi & PIN demo disimpan apa adanya karena ini prototipe tanpa server.
  // Implementasi produksi wajib menyimpan hash (bcrypt/argon2) di server.
  // Login memakai email karyawan (atau ID karyawan) + kata sandi, atau + PIN 6 digit dari HR.
  S.users = [
    { id: 'u1', username: 'budi', password: 'budi1234', pin: '111111', roles: ['employee'], employeeId: 'e1', active: true },
    { id: 'u2', username: 'siti', password: 'karyawan123', pin: '482915', roles: ['employee'], employeeId: 'e2', active: true },
    { id: 'u3', username: 'andi', password: 'karyawan123', pin: '730264', roles: ['employee'], employeeId: 'e3', active: true },
    { id: 'u4', username: 'dewi', password: 'karyawan123', pin: '195837', roles: ['employee'], employeeId: 'e4', active: true },
    { id: 'u5', username: 'rudi', password: 'rudi1234', pin: '222222', roles: ['employee', 'approver'], employeeId: 'e5', active: true },
    { id: 'u6', username: 'nur', password: 'karyawan123', pin: '604713', roles: ['employee'], employeeId: 'e6', active: true },
    { id: 'u7', username: 'admin', password: 'admin1234', pin: '333333', roles: ['employee', 'admin', 'payroll'], employeeId: 'e7', active: true },
    { id: 'u0', username: 'super', email: 'super@nusantara.co.id', password: 'super1234', pin: '444444', roles: ['superadmin'], employeeId: null, active: true },
  ];

  // Riwayat absensi 40 hari terakhir.
  for (let i = 40; i >= 1; i--) {
    const day = addDays(today, -i);
    if (isHoliday(day)) continue;
    for (const e of S.employees) {
      const sh = shift(e.shiftId);
      if (!sh.days.includes(dow(day))) continue;
      if (rnd() < 0.04) continue; // tidak hadir
      const lateRoll = rnd();
      const inOff = lateRoll < 0.15 ? Math.round(16 + rnd() * 35) : Math.round(-25 + rnd() * 35);
      const ci = toMin(sh.start) + inOff;
      const ot = rnd() < 0.2; // sebagian hari: lembur lewat tombol setelah absen pulang
      const co = toMin(sh.end) + Math.round(rnd() * (ot ? 5 : 20));
      const os = co + 2, oe = os + 60 + Math.round(rnd() * 90);
      const l = loc(e.locationIds[0]);
      const g = (t) => {
        const lat = +(l.lat + (rnd() - 0.5) * 0.0008).toFixed(6);
        const lng = +(l.lng + (rnd() - 0.5) * 0.0008).toFixed(6);
        return { at: atTime(day, t), lat, lng, accuracy: Math.round(8 + rnd() * 30), locationId: l.id, distance: Math.round(haversine(lat, lng, l.lat, l.lng)), valid: true };
      };
      const late = inOff > sh.tolerance;
      const bs = toMin(sh.start) + Math.round((toMin(sh.end) - toMin(sh.start)) / 2) - 30 + Math.round(rnd() * 60);
      const allowed = sh.breakMin;
      const used = allowed - 5 + Math.round(rnd() * 14);
      S.attendance.push({
        id: uid('a'), employeeId: e.id, date: day, shiftId: sh.id, checkIn: g(ci), checkOut: g(co),
        breakStart: atTime(day, bs), breakEnd: atTime(day, bs + used), breakOver: Math.max(0, used - allowed),
        otStart: ot ? g(os) : null, otEnd: ot ? g(oe) : null,
        status: late ? 'Terlambat' : 'Hadir', lateMin: late ? inOff : 0, review: false, corrected: false, note: '',
      });
    }
  }

  const workdayAgo = (eid, min) => {
    const e = S.employees.find((x) => x.id === eid);
    for (let i = min; i < 40; i++) {
      const d = addDays(today, -i);
      if (shift(e.shiftId).days.includes(dow(d)) && !isHoliday(d)) return d;
    }
    return addDays(today, -min);
  };
  const dropRec = (eid, d) => { S.attendance = S.attendance.filter((a) => !(a.employeeId === eid && a.date === d)); };
  const H = (at, by, action, note = '') => ({ at, by, action, note });

  const sickDay = workdayAgo('e2', 6); dropRec('e2', sickDay);
  const permDay = workdayAgo('e1', 12);
  const corrDay = workdayAgo('e3', 2);
  const corrRec = S.attendance.find((a) => a.employeeId === 'e3' && a.date === corrDay);
  if (corrRec) corrRec.checkOut = null;
  const otDay = workdayAgo('e6', 3);
  const nextWd = (() => { for (let i = 7; i < 30; i++) { const d = addDays(today, i); if ([1, 2, 3, 4, 5].includes(dow(d)) && !isHoliday(d)) return d; } return addDays(today, 7); })();

  S.requests = [
    { id: 'r1', employeeId: 'e1', type: 'Cuti', start: nextWd, end: addDays(nextWd, 1), startTime: '', endTime: '', reason: 'Acara keluarga di Parepare', attachment: null, correction: null, status: 'Menunggu Persetujuan', approverId: 'e5', createdAt: ago(1), history: [H(ago(1), 'Budi Santoso', 'Dikirim')] },
    { id: 'r2', employeeId: 'e2', type: 'Sakit', start: sickDay, end: sickDay, startTime: '', endTime: '', reason: 'Demam dan flu', attachment: { name: 'surat-dokter.pdf', size: 182000, type: 'application/pdf' }, correction: null, status: 'Disetujui', approverId: 'e5', createdAt: ago(6, 2), history: [H(ago(6, 2), 'Siti Rahmawati', 'Dikirim'), H(ago(6, 1), 'Rudi Hartono', 'Disetujui', 'Semoga lekas sembuh')] },
    { id: 'r3', employeeId: 'e3', type: 'Koreksi Absensi', start: corrDay, end: corrDay, startTime: '', endTime: '', reason: 'Lupa check-out karena rapat sampai malam', attachment: null, correction: { kind: 'Lupa check-out', time: '18:30' }, status: 'Menunggu Persetujuan', approverId: 'e5', createdAt: ago(1, 3), history: [H(ago(1, 3), 'Andi Pratama', 'Dikirim')] },
    { id: 'r4', employeeId: 'e6', type: 'Lembur', start: otDay, end: otDay, startTime: '18:00', endTime: '21:00', reason: 'Stock opname akhir bulan', attachment: null, correction: null, status: 'Disetujui', approverId: 'e5', createdAt: ago(4), history: [H(ago(4), 'Nur Aisyah', 'Dikirim'), H(ago(3, 20), 'Rudi Hartono', 'Disetujui')] },
    { id: 'r5', employeeId: 'e1', type: 'Izin', start: permDay, end: permDay, startTime: '', endTime: '', reason: 'Mengurus dokumen kependudukan', attachment: null, correction: null, status: 'Ditolak', approverId: 'e5', createdAt: ago(13), history: [H(ago(13), 'Budi Santoso', 'Dikirim'), H(ago(12, 20), 'Rudi Hartono', 'Ditolak', 'Bentrok dengan audit internal, ajukan di hari lain')] },
    { id: 'r6', employeeId: 'e4', type: 'Izin Keluar Kantor', start: today, end: today, startTime: '13:00', endTime: '15:00', reason: 'Setor dokumen pajak ke KPP', attachment: null, correction: null, status: 'Menunggu Persetujuan', approverId: 'e5', createdAt: ago(0, 2), history: [H(ago(0, 2), 'Dewi Lestari', 'Dikirim')] },
  ];

  // Penggajian bulan lalu (sudah dibayar).
  const pm = prevMonth(today.slice(0, 7));
  S.payroll.push({
    id: 'pay1', period: pm, status: 'Dibayar', payDate: pm + '-28', createdAt: ago(10),
    records: S.employees.map((e) => calcRecord(e, pm)),
    history: [H(ago(10), 'Rina Wulandari', 'Dibuat'), H(ago(8), 'Super Admin', 'Disetujui'), H(ago(7), 'Rina Wulandari', 'Diterbitkan'), H(ago(6), 'Rina Wulandari', 'Dibayar')],
  });

  S.announcements = [
    { id: 'an1', title: 'Jadwal libur Natal & Tahun Baru', body: 'Kantor libur pada 24–25 Desember dan 1 Januari. Absensi tidak diwajibkan pada tanggal tersebut.', target: 'all', createdAt: ago(2), by: 'Rina Wulandari' },
    { id: 'an2', title: 'Stock opname gudang', body: 'Tim Operasional diminta hadir lebih awal pukul 07.00 pada hari Sabtu terakhir bulan ini.', target: 'd1', createdAt: ago(5), by: 'Rudi Hartono' },
  ];
  S.notifications = [
    { id: uid('n'), userId: 'u1', text: `Slip gaji periode ${pm} telah diterbitkan.`, at: ago(7), read: false },
    { id: uid('n'), userId: 'u1', text: 'Pengumuman baru: Jadwal libur Natal & Tahun Baru', at: ago(2), read: false },
    { id: uid('n'), userId: 'u5', text: 'Pengajuan Cuti baru dari Budi Santoso menunggu persetujuan Anda.', at: ago(1), read: false },
  ];
  S.audit = [
    { id: uid('lg'), at: ago(6), actor: 'Rina Wulandari', action: 'Penerbitan slip gaji', object: `Penggajian ${pm}`, summary: `${S.employees.length} slip diterbitkan` },
    { id: uid('lg'), at: ago(10), actor: 'Super Admin', action: 'Ubah pengaturan', object: 'Pengaturan sistem', summary: 'Zona waktu: Asia/Makassar' },
  ];
  return S;
}
