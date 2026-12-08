// Role-Based Access Control. Semua aksi di api.js memanggil guard() — tidak hanya menyembunyikan menu.
import { store } from './store.js';
import { emp } from './domain.js';

export const ROLES = ['employee', 'approver', 'admin', 'payroll', 'superadmin'];
export const ROLE_LABEL = { employee: 'Karyawan', approver: 'Approver/Atasan', admin: 'Admin/HR', payroll: 'Payroll', superadmin: 'Super Admin' };

export const PERM_LIST = [
  ['portal', 'Akses portal karyawan'],
  ['admin.access', 'Akses panel admin'],
  ['dashboard.view', 'Lihat dashboard'],
  ['employee.manage', 'Kelola karyawan'],
  ['org.manage', 'Kelola departemen & jabatan'],
  ['attendance.manage', 'Kelola absensi & koreksi'],
  ['location.manage', 'Kelola lokasi absensi'],
  ['shift.manage', 'Kelola jadwal & shift'],
  ['request.approve', 'Menyetujui pengajuan tim'],
  ['request.manageAll', 'Lihat & putuskan semua pengajuan'],
  ['payroll.manage', 'Kelola penggajian'],
  ['report.view', 'Lihat & ekspor laporan'],
  ['announcement.manage', 'Kelola pengumuman'],
  ['audit.view', 'Lihat audit log'],
  ['settings.manage', 'Pengaturan sistem, role & permission'],
];

const ADMIN_BASE = ['admin.access', 'dashboard.view', 'employee.manage', 'org.manage', 'attendance.manage', 'location.manage', 'shift.manage', 'request.approve', 'request.manageAll', 'announcement.manage', 'report.view', 'audit.view'];
export const DEFAULT_PERMS = {
  employee: ['portal'],
  approver: ['portal', 'admin.access', 'request.approve'],
  admin: ['portal', ...ADMIN_BASE],
  payroll: ['admin.access', 'payroll.manage'],
  superadmin: [...ADMIN_BASE, 'payroll.manage', 'settings.manage'],
};

export const ADMIN_MENU = [
  { key: 'dashboard', label: 'Dashboard', icon: 'grid', perm: 'dashboard.view' },
  { key: 'karyawan', label: 'Karyawan', icon: 'users', perm: 'employee.manage' },
  { key: 'organisasi', label: 'Organisasi', icon: 'org', perm: 'org.manage' },
  { key: 'absensi', label: 'Absensi', icon: 'clock', perm: 'attendance.manage' },
  { key: 'lokasi', label: 'Lokasi Absensi', icon: 'pin', perm: 'location.manage' },
  { key: 'jadwal', label: 'Jadwal Kerja', icon: 'calendar', perm: 'shift.manage' },
  { key: 'pengajuan', label: 'Pengajuan', icon: 'inbox', perm: 'request.approve' },
  { key: 'penggajian', label: 'Penggajian', icon: 'money', perm: 'payroll.manage' },
  { key: 'laporan', label: 'Laporan', icon: 'chart', perm: 'report.view' },
  { key: 'pengumuman', label: 'Pengumuman', icon: 'mega', perm: 'announcement.manage' },
  { key: 'whatsapp', label: 'WhatsApp', icon: 'chat', perm: 'settings.manage' },
  { key: 'pengaturan', label: 'Pengaturan', icon: 'gear', perm: 'settings.manage' },
  { key: 'audit', label: 'Audit Log', icon: 'list', perm: 'audit.view' },
  { key: 'sampah', label: 'Tempat Sampah', icon: 'trash', perm: 'settings.manage', superOnly: true },
];

export const me = () => (store.session ? store.db.users.find((u) => u.id === store.session.userId) : null);
export const myEmp = () => { const u = me(); return u && u.employeeId ? emp(u.employeeId) : null; };

/** Super Admin: satu-satunya yang dapat menghapus data (lewat Tempat Sampah). */
export const isSuper = () => { const u = me(); return !!u && u.active !== false && u.roles.includes('superadmin'); };
/** Menu boleh tampil? Menu bertanda superOnly hanya untuk Super Admin. */
export const menuOk = (m) => (m.superOnly ? isSuper() : can(m.perm));

export function can(p) {
  const u = me();
  if (!u || u.active === false) return false;
  return u.roles.some((r) => (store.db.rolePerms[r] || []).includes(p));
}
export function guard(p) {
  if (!can(p)) throw new Error('Akses ditolak: Anda tidak memiliki izin untuk tindakan ini.');
}
export const portalOk = () => can('portal') && !!myEmp();
export function adminHome() {
  const m = ADMIN_MENU.find(menuOk);
  return m ? 'a/' + m.key : null;
}

function isTeam(r, u) { return r.approverId === u.employeeId || emp(r.employeeId)?.supervisorId === u.employeeId; }
export function canSeeReq(r) {
  const u = me();
  if (!u) return false;
  if (r.employeeId === u.employeeId) return true;
  if (can('request.manageAll')) return true;
  return can('request.approve') && isTeam(r, u);
}
export function canDecide(r) {
  const u = me();
  if (!u || r.employeeId === u.employeeId || r.status !== 'Menunggu Persetujuan') return false;
  if (can('request.manageAll')) return true;
  return can('request.approve') && isTeam(r, u);
}
export function actorName() {
  const u = me();
  if (!u) return 'Sistem';
  return (u.employeeId && emp(u.employeeId)?.name) || (u.roles?.includes('superadmin') ? 'Super Admin' : u.username);
}
