// Membuat SQL data uji (perusahaan contoh) dari src/lib/seed.js.
// Pakai: node supabase/seed/make-seed.mjs > supabase/seed/seed.sql
// Lalu jalankan seed.sql di SQL Editor Supabase (proyek UJI saja, bukan produksi).
import { randomUUID } from 'node:crypto';
import { seed } from '../../src/lib/seed.js';
import { TABLES, toRow, recordsOf } from '../../src/lib/schema.js';

const S = seed();
S.settings.company = 'PT Nusantara Contoh';
S.settings.demoMode = false;

// Akun uji: email & kata sandi/PIN sama seperti versi demo.
const ACC = {
  u1: ['budi@nusantara.co.id', 'budi1234', '111111'],
  u2: ['siti@nusantara.co.id', 'karyawan123', '482915'],
  u3: ['andi@nusantara.co.id', 'karyawan123', '730264'],
  u4: ['dewi@nusantara.co.id', 'karyawan123', '195837'],
  u5: ['rudi@nusantara.co.id', 'rudi1234', '222222'],
  u6: ['nur@nusantara.co.id', 'karyawan123', '604713'],
  u7: ['rina@nusantara.co.id', 'admin1234', '333333'],
  u0: ['super@nusantara.co.id', 'super1234', '444444'],
};
const uuid = {};
for (const u of S.users) uuid[u.id] = randomUUID();

const q = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
function lit(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  if (Array.isArray(v) && v.every((x) => typeof x !== 'object')) return q(`{${v.map((x) => `"${String(x).replace(/"/g, '\\"')}"`).join(',')}}`);
  if (typeof v === 'object') return q(JSON.stringify(v)) + '::jsonb';
  return q(v);
}
function insert(table, rows) {
  if (!rows.length) return '';
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const out = [];
  for (let i = 0; i < rows.length; i += 200) {
    const vals = rows.slice(i, i + 200).map((r) => `(${cols.map((c) => (c in r ? lit(r[c]) : 'default')).join(',')})`);
    out.push(`insert into public.${table} (${cols.map((c) => `"${c}"`).join(',')}) values\n${vals.join(',\n')};`);
  }
  return out.join('\n');
}

const sql = ['begin;'];
sql.push(`insert into public.settings (id, data, role_perms) values (1, ${lit(S.settings)}, ${lit(S.rolePerms)})
on conflict (id) do update set data = excluded.data, role_perms = excluded.role_perms;`);

// Auth users + identities.
for (const u of S.users) {
  const [email, pw, pin] = ACC[u.id];
  const id = uuid[u.id];
  sql.push(`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', '${id}', 'authenticated', 'authenticated', ${q(email)}, extensions.crypt(${q(pw)}, extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), '${id}', '${id}', jsonb_build_object('sub', '${id}', 'email', ${q(email)}, 'email_verified', true), 'email', now(), now(), now());
select public.set_pin('${id}', ${q(pin)});`);
}

const data = {
  ...S,
  users: S.users.map((u) => ({ ...u, id: uuid[u.id], username: u.username, email: u.email || ACC[u.id][0], devices: undefined })),
  notifications: S.notifications.map((n) => ({ ...n, userId: uuid[n.userId] })),
  payrollRecords: recordsOf(S.payroll),
};
// Karyawan disisipkan tanpa atasan dulu (FK ke dirinya sendiri), lalu atasan diisi.
for (const t of TABLES) {
  if (t.key === 'attendance') continue; // dibuat di SQL (lihat bawah) agar file kecil
  let rows = (data[t.key] || []).map((o) => toRow(t, o));
  if (t.key === 'employees') rows = rows.map((r) => ({ ...r, supervisor_id: null }));
  sql.push(insert(t.table, rows));
  if (t.key === 'employees') for (const e of S.employees) if (e.supervisorId) sql.push(`update public.employees set supervisor_id = ${q(e.supervisorId)} where id = ${q(e.id)};`);
}
// Riwayat absensi 40 hari terakhir dibuat langsung di database.
sql.push(`insert into public.attendance (id, employee_id, date, shift_id, check_in, check_out, break_start, break_end, break_over, status, late_min, review, corrected, note)
select 'a' || substr(md5(e.id || d::text), 1, 12), e.id, d::date, s.id,
  jsonb_build_object('at', ci, 'lat', round((l.lat + r.j1 * 0.0008)::numeric, 6), 'lng', round((l.lng + r.j2 * 0.0008)::numeric, 6), 'accuracy', r.acc, 'locationId', l.id, 'distance', round(abs(r.j1) * 60), 'valid', true),
  jsonb_build_object('at', co, 'lat', round((l.lat - r.j2 * 0.0008)::numeric, 6), 'lng', round((l.lng + r.j1 * 0.0008)::numeric, 6), 'accuracy', r.acc, 'locationId', l.id, 'distance', round(abs(r.j2) * 60), 'valid', true),
  bs, bs + (r.bused || ' minutes')::interval, greatest(0, r.bused - (public.to_min(s.break_end) - public.to_min(s.break_start))),
  case when r.inoff > s.tolerance then 'Terlambat' else 'Hadir' end, case when r.inoff > s.tolerance then r.inoff else 0 end, false, false, ''
from public.employees e
join public.shifts s on s.id = e.shift_id
join public.locations l on l.id = e.location_ids[1]
cross join generate_series(current_date - 40, current_date - 1, interval '1 day') d
cross join lateral (select
  case when random() < 0.15 then 16 + floor(random() * 35)::int else -25 + floor(random() * 35)::int end as inoff,
  floor(random() * 45)::int as outoff, random() - 0.5 as j1, random() - 0.5 as j2, 8 + floor(random() * 30)::int as acc,
  floor(random() * 8)::int as boff, (public.to_min(s.break_end) - public.to_min(s.break_start)) - 5 + floor(random() * 14)::int as bused,
  random() as skip where d is not null) r
cross join lateral (select
  ((d::date + make_interval(mins => public.to_min(s.start) + r.inoff))::timestamp at time zone public.app_tz()) as ci,
  ((d::date + make_interval(mins => public.to_min(s."end") + r.outoff))::timestamp at time zone public.app_tz()) as co,
  ((d::date + make_interval(mins => public.to_min(s.break_start) + r.boff))::timestamp at time zone public.app_tz()) as bs) t
where extract(dow from d)::int = any(s.days) and r.skip > 0.04
  and not exists (select 1 from public.holidays h where h.date = d::date);
delete from public.attendance a using public.requests r
  where r.status = 'Disetujui' and r.type in ('Izin', 'Sakit', 'Cuti') and a.employee_id = r.employee_id and a.date between r."start" and r."end";
update public.attendance a set check_out = null from public.requests r
  where r.type = 'Koreksi Absensi' and r.status = 'Menunggu Persetujuan' and a.employee_id = r.employee_id and a.date = r."start";`);
sql.push('commit;');
process.stdout.write(sql.filter(Boolean).join('\n') + '\n');
