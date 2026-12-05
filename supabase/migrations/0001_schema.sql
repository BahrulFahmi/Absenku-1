-- AbsenKu: skema satu perusahaan per instalasi.
-- Setiap tabel memakai id teks (dibuat klien) agar cocok dengan cache aplikasi.
-- Semua tabel dilindungi RLS; aturan bisnis kritis dijaga trigger di server.

create extension if not exists pgcrypto with schema extensions;

/* ---------- Tabel ---------- */
create table public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  role_perms jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.departments (
  id text primary key, name text not null, active boolean not null default true,
  updated_at timestamptz not null default now()
);
create table public.positions (
  id text primary key, name text not null, active boolean not null default true,
  updated_at timestamptz not null default now()
);
create table public.locations (
  id text primary key, name text not null, address text not null default '',
  lat double precision not null, lng double precision not null,
  radius int not null check (radius between 10 and 5000),
  active boolean not null default true, access jsonb,
  updated_at timestamptz not null default now()
);
create table public.shifts (
  id text primary key, name text not null,
  "start" text not null, "end" text not null, open text not null, close text not null,
  tolerance int not null default 0, early_tol int not null default 0, break_tol int not null default 0,
  break_start text not null default '', break_end text not null default '',
  days int[] not null default '{1,2,3,4,5}', active boolean not null default true,
  updated_at timestamptz not null default now()
);
create table public.holidays (
  id text primary key, date date not null unique, name text not null,
  updated_at timestamptz not null default now()
);

create table public.employees (
  id text primary key,
  nik text not null, name text not null, email text not null,
  phone text not null default '', address text not null default '',
  dept_id text references public.departments(id), pos_id text references public.positions(id),
  supervisor_id text references public.employees(id),
  join_date date, emp_status text not null default 'Tetap', active boolean not null default true,
  shift_id text references public.shifts(id), location_ids text[] not null default '{}',
  base numeric(14,2) not null default 0, allowance numeric(14,2) not null default 0, bank text not null default '',
  leave_quota int,
  updated_at timestamptz not null default now()
);
create unique index employees_nik_key on public.employees (lower(nik));
create unique index employees_email_key on public.employees (lower(email));

-- Akun aplikasi (1:1 dengan auth.users). Dibuat hanya oleh Edge Function admin-users / seed.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null, email text,
  roles text[] not null default '{employee}',
  employee_id text unique references public.employees(id),
  active boolean not null default true,
  devices jsonb not null default '[]'::jsonb,
  prefs jsonb,
  updated_at timestamptz not null default now()
);

-- PIN login disimpan sebagai hash bcrypt. Tidak dapat dibaca klien (tanpa policy).
create table public.credentials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text,
  updated_at timestamptz not null default now()
);
create table public.login_attempts (
  id bigint generated always as identity primary key,
  ident text not null, ok boolean not null, at timestamptz not null default now()
);
create index login_attempts_ident_at on public.login_attempts (ident, at desc);

create table public.attendance (
  id text primary key,
  employee_id text not null references public.employees(id),
  date date not null,
  shift_id text references public.shifts(id),
  check_in jsonb, check_out jsonb,
  break_start timestamptz, break_end timestamptz, break_over int not null default 0,
  status text not null default 'Hadir', late_min int not null default 0, early_min int not null default 0,
  review boolean not null default false, corrected boolean not null default false,
  note text not null default '', internal_note text,
  updated_at timestamptz not null default now(),
  unique (employee_id, date)
);
create index attendance_date on public.attendance (date);

create table public.requests (
  id text primary key,
  employee_id text not null references public.employees(id),
  type text not null check (type in ('Izin','Sakit','Cuti','Lembur','Izin Keluar Kantor','Koreksi Absensi')),
  "start" date not null, "end" date not null,
  start_time text not null default '', end_time text not null default '',
  reason text not null, attachment jsonb, correction jsonb,
  status text not null default 'Menunggu Persetujuan'
    check (status in ('Menunggu Persetujuan','Disetujui','Ditolak','Perlu Revisi','Dibatalkan')),
  approver_id text references public.employees(id),
  created_at timestamptz not null default now(),
  history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create index requests_employee on public.requests (employee_id);
create index requests_approver on public.requests (approver_id);

create table public.payroll (
  id text primary key, period text not null unique check (period ~ '^\d{4}-\d{2}$'),
  status text not null default 'Draft'
    check (status in ('Draft','Dalam Pemeriksaan','Disetujui','Diterbitkan','Dibayar')),
  pay_date date, created_at timestamptz not null default now(),
  history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create table public.payroll_records (
  id text primary key, -- payroll_id || ':' || employee_id
  payroll_id text not null references public.payroll(id) on delete cascade,
  employee_id text not null references public.employees(id),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  unique (payroll_id, employee_id)
);

create table public.announcements (
  id text primary key, title text not null, body text not null, target text not null default 'all',
  created_at timestamptz not null default now(), "by" text not null default '',
  updated_at timestamptz not null default now()
);
create table public.notifications (
  id text primary key, user_id uuid not null references auth.users(id) on delete cascade,
  text text not null, at timestamptz not null default now(), read boolean not null default false,
  updated_at timestamptz not null default now()
);
create index notifications_user on public.notifications (user_id, at desc);

create table public.audit (
  id text primary key, at timestamptz not null default now(),
  actor text not null default 'Sistem', actor_id uuid,
  action text not null, object text not null default '', summary text not null default '',
  extra jsonb,
  updated_at timestamptz not null default now()
);
create index audit_at on public.audit (at desc);

create table public.wa_outbox (
  id text primary key, at timestamptz not null default now(), data jsonb not null,
  updated_at timestamptz not null default now()
);

/* ---------- Kolom updated_at otomatis ---------- */
create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['settings','departments','positions','locations','shifts','holidays','employees','profiles',
    'attendance','requests','payroll','payroll_records','announcements','notifications','audit','wa_outbox'] loop
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

/* ---------- Fungsi bantu hak akses ---------- */
create or replace function public.my_emp() returns text language sql stable security definer set search_path = '' as $$
  select employee_id from public.profiles where id = auth.uid() and active
$$;

create or replace function public.has_perm(p text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles pr, public.settings s, unnest(pr.roles) r
    where pr.id = auth.uid() and pr.active and coalesce(s.role_perms -> r, '[]'::jsonb) ? p
  )
$$;

-- Atasan langsung dari karyawan tsb (untuk melihat & memutuskan pengajuan tim).
create or replace function public.is_my_team(emp text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.employees e where e.id = emp and e.supervisor_id = public.my_emp())
$$;

create or replace function public.staff_view() returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_perm('employee.manage') or public.has_perm('attendance.manage') or public.has_perm('payroll.manage')
      or public.has_perm('report.view') or public.has_perm('dashboard.view') or public.has_perm('location.manage')
      or public.has_perm('shift.manage') or public.has_perm('request.manageAll')
$$;

create or replace function public.to_min(t text) returns int language sql immutable set search_path = '' as $$
  select case when t ~ '^\d{1,2}:\d{2}$' then split_part(t, ':', 1)::int * 60 + split_part(t, ':', 2)::int else null end
$$;

create or replace function public.haversine(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8
language sql immutable set search_path = '' as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

create or replace function public.app_tz() returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select data ->> 'tz' from public.settings where id = 1), 'Asia/Jakarta')
$$;

/* ---------- Data publik & direktori ---------- */
-- Dipakai halaman login sebelum masuk: hanya nama, tema, zona waktu.
create or replace function public.public_settings() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('company', data ->> 'company', 'appName', data ->> 'appName', 'theme', data ->> 'theme', 'tz', data ->> 'tz')
  from public.settings where id = 1
$$;

-- Nama & struktur semua karyawan (tanpa gaji, kontak) untuk semua pengguna yang login.
create or replace function public.directory() returns table (
  id text, nik text, name text, dept_id text, pos_id text, supervisor_id text, active boolean, shift_id text,
  user_id uuid, user_active boolean, is_hr boolean
) language sql stable security definer set search_path = '' as $$
  select e.id, e.nik, e.name, e.dept_id, e.pos_id, e.supervisor_id, e.active, e.shift_id,
         p.id, p.active, coalesce('admin' = any(p.roles), false)
  from public.employees e left join public.profiles p on p.employee_id = e.id
  where auth.uid() is not null
$$;

-- Nama akun lain yang pernah login dari perangkat yang sama (deteksi titip akun).
create or replace function public.device_users(device text) returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(coalesce(e.name, p.username)), '{}')
  from public.profiles p left join public.employees e on e.id = p.employee_id
  where auth.uid() is not null and p.id <> auth.uid() and p.devices @> jsonb_build_array(jsonb_build_object('id', device))
$$;

/* ---------- PIN & login (hanya service role / Edge Function) ---------- */
create or replace function public.auth_lookup(ident text) returns table (user_id uuid, email text, active boolean)
language sql stable security definer set search_path = '' as $$
  with i as (select lower(trim(ident)) v)
  select u.id, u.email::text, p.active and coalesce(e.active, true)
  from i, public.profiles p
  join auth.users u on u.id = p.id
  left join public.employees e on e.id = p.employee_id
  where lower(e.email) = i.v or lower(e.nik) = i.v or lower(p.email) = i.v or lower(p.username) = i.v or lower(u.email) = i.v
  limit 1
$$;

create or replace function public.set_pin(uid uuid, pin text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if pin !~ '^\d{6}$' then raise exception 'PIN harus 6 angka.'; end if;
  insert into public.credentials (user_id, pin_hash) values (uid, extensions.crypt(pin, extensions.gen_salt('bf', 10)))
  on conflict (user_id) do update set pin_hash = excluded.pin_hash, updated_at = now();
end $$;

create or replace function public.verify_pin(uid uuid, pin text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.credentials c where c.user_id = uid and c.pin_hash is not null
                 and c.pin_hash = extensions.crypt(pin, c.pin_hash))
$$;

revoke execute on function public.auth_lookup(text), public.set_pin(uuid, text), public.verify_pin(uuid, text) from public, anon, authenticated;
grant execute on function public.auth_lookup(text), public.set_pin(uuid, text), public.verify_pin(uuid, text) to service_role;
revoke execute on function public.directory(), public.device_users(text) from public, anon;
grant execute on function public.public_settings() to anon, authenticated;
