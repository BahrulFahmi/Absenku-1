// Pemetaan koleksi cache aplikasi (store.db) <-> tabel Supabase.
// Kolom ditulis camelCase di aplikasi dan snake_case di database.

export const snake = (k) => k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());

export const TABLES = [
  // trash: true = baris dengan deleted_at ada di Tempat Sampah (hanya Super Admin yang menerimanya dari server).
  { key: 'departments', trash: true, cols: ['id', 'name', 'active'] },
  { key: 'positions', trash: true, cols: ['id', 'name', 'active'] },
  { key: 'shifts', trash: true, cols: ['id', 'name', 'start', 'end', 'open', 'close', 'tolerance', 'earlyTol', 'breakTol', 'breakMin', 'breakStart', 'breakEnd', 'days', 'active'] },
  { key: 'locations', trash: true, cols: ['id', 'name', 'address', 'lat', 'lng', 'radius', 'active', 'access'] },
  { key: 'holidays', trash: true, cols: ['id', 'date', 'name'] },
  { key: 'employees', trash: true, cols: ['id', 'nik', 'name', 'email', 'phone', 'address', 'deptId', 'posId', 'supervisorId', 'joinDate', 'empStatus', 'active', 'shiftId', 'locationIds', 'base', 'allowance', 'bank', 'leaveQuota'], since: true },
  // Akun dibuat lewat Edge Function admin-users, jadi klien hanya mengubah.
  { key: 'users', table: 'profiles', cols: ['id', 'username', 'email', 'roles', 'employeeId', 'active', 'devices', 'prefs'], noInsert: true, noDelete: true },
  { key: 'attendance', cols: ['id', 'employeeId', 'date', 'shiftId', 'checkIn', 'checkOut', 'breakStart', 'breakEnd', 'breakOver', 'otStart', 'otEnd', 'status', 'lateMin', 'earlyMin', 'review', 'corrected', 'note', 'internalNote'], returning: true, since: true },
  { key: 'requests', cols: ['id', 'employeeId', 'type', 'start', 'end', 'startTime', 'endTime', 'reason', 'attachment', 'correction', 'status', 'approverId', 'createdAt', 'history'], returning: true, since: true },
  { key: 'payroll', trash: true, cols: ['id', 'period', 'status', 'payDate', 'createdAt', 'history'] },
  // Baris slip diturunkan dari payroll[].records (lihat recordsOf).
  { key: 'payrollRecords', table: 'payroll_records', cols: ['id', 'payrollId', 'employeeId', 'data'], bulk: true },
  { key: 'announcements', trash: true, cols: ['id', 'title', 'body', 'target', 'createdAt', 'by'] },
  { key: 'notifications', cols: ['id', 'userId', 'text', 'at', 'read'], since: true },
  { key: 'audit', cols: ['id', 'at', 'actor', 'action', 'object', 'summary'], rest: 'extra', insertOnly: true, since: true },
  { key: 'waOutbox', table: 'wa_outbox', cols: ['id', 'at'], rest: 'data', since: true },
];
for (const t of TABLES) t.table = t.table || snake(t.key);

/** Objek aplikasi -> baris tabel. Nilai undefined dihilangkan agar default kolom berlaku. */
export function toRow(spec, o) {
  const row = {};
  for (const c of spec.cols) if (o[c] !== undefined) row[snake(c)] = o[c];
  if (spec.rest) {
    const rest = {};
    for (const [k, v] of Object.entries(o)) if (!spec.cols.includes(k) && !k.startsWith('_') && v !== undefined) rest[k] = v;
    row[spec.rest] = rest;
  }
  return row;
}

/** Baris tabel -> objek aplikasi. */
export function fromRow(spec, row) {
  const o = {};
  for (const c of spec.cols) o[c] = row[snake(c)] ?? null;
  if (spec.rest && row[spec.rest]) Object.assign(o, row[spec.rest]);
  return o;
}

/** payroll[].records -> baris payroll_records. */
export function recordsOf(payroll) {
  const out = [];
  for (const p of payroll || []) for (const r of p.records || []) out.push({ id: `${p.id}:${r.employeeId}`, payrollId: p.id, employeeId: r.employeeId, data: r });
  return out;
}
