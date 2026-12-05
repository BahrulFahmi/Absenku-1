-- Tempat Sampah: hanya Super Admin yang dapat menghapus data.
-- Hapus = pindah ke Tempat Sampah (deleted_at diisi). Data di sampah disembunyikan dari semua pengguna
-- kecuali Super Admin, dan dapat dipulihkan atau dihapus permanen lewat RPC di bawah.
-- HR/Admin hanya dapat menonaktifkan; hapus langsung lewat API ditolak untuk semua orang.

/* ---------- Kolom sampah ---------- */
do $$
declare t text;
begin
  foreach t in array array['employees','departments','positions','shifts','locations','holidays','announcements','payroll'] loop
    execute format('alter table public.%I add column if not exists deleted_at timestamptz, add column if not exists deleted_by text, add column if not exists deleted_meta jsonb', t);
    execute format('create index if not exists %I on public.%I (deleted_at) where deleted_at is not null', t || '_trash', t);
  end loop;
end $$;

-- Data di sampah tidak boleh menghalangi data baru (tanggal libur, periode gaji, email/ID karyawan yang sama).
alter table public.holidays drop constraint if exists holidays_date_key;
create unique index if not exists holidays_date_live on public.holidays (date) where deleted_at is null;
alter table public.payroll drop constraint if exists payroll_period_key;
create unique index if not exists payroll_period_live on public.payroll (period) where deleted_at is null;
drop index if exists public.employees_nik_key;
drop index if exists public.employees_email_key;
create unique index if not exists employees_nik_live on public.employees (lower(nik)) where deleted_at is null;
create unique index if not exists employees_email_live on public.employees (lower(email)) where deleted_at is null;

/* ---------- Fungsi bantu ---------- */
create or replace function public.is_superadmin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and 'superadmin' = any(roles))
$$;

-- Karyawan masih ada (tidak di Tempat Sampah).
create or replace function public.emp_live(emp text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.employees where id = emp and deleted_at is null)
$$;

-- Karyawan di sampah tidak lagi dianggap pemilik akun / tidak punya izin apa pun.
create or replace function public.my_emp() returns text language sql stable security definer set search_path = '' as $$
  select p.employee_id from public.profiles p join public.employees e on e.id = p.employee_id
  where p.id = auth.uid() and p.active and e.deleted_at is null
$$;

create or replace function public.has_perm(p text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles pr, public.settings s, unnest(pr.roles) r
    where pr.id = auth.uid() and pr.active and coalesce(s.role_perms -> r, '[]'::jsonb) ? p
      and (pr.employee_id is null or public.emp_live(pr.employee_id))
  )
$$;

create or replace function public.directory() returns table (
  id text, nik text, name text, dept_id text, pos_id text, supervisor_id text, active boolean, shift_id text,
  user_id uuid, user_active boolean, is_hr boolean
) language sql stable security definer set search_path = '' as $$
  select e.id, e.nik, e.name, e.dept_id, e.pos_id, e.supervisor_id, e.active, e.shift_id,
         p.id, p.active, coalesce('admin' = any(p.roles), false)
  from public.employees e left join public.profiles p on p.employee_id = e.id
  where auth.uid() is not null and e.deleted_at is null
$$;

-- Login ditolak untuk karyawan yang ada di Tempat Sampah.
create or replace function public.auth_lookup(ident text) returns table (user_id uuid, email text, active boolean)
language sql stable security definer set search_path = '' as $$
  with i as (select lower(trim(ident)) v)
  select u.id, u.email::text, p.active and (e.id is null or (e.active and e.deleted_at is null))
  from i, public.profiles p
  join auth.users u on u.id = p.id
  left join public.employees e on e.id = p.employee_id
  where lower(e.email) = i.v or lower(e.nik) = i.v or lower(p.email) = i.v or lower(p.username) = i.v or lower(u.email) = i.v
  limit 1
$$;

create or replace function public.auth_lookup_pin(pin text) returns table (user_id uuid, email text, active boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email::text, p.active and (e.id is null or (e.active and e.deleted_at is null))
  from public.credentials c
  join auth.users u on u.id = c.user_id
  join public.profiles p on p.id = c.user_id
  left join public.employees e on e.id = p.employee_id
  where c.pin_lookup = public.pin_digest(pin) and c.pin_hash = extensions.crypt(pin, c.pin_hash)
  limit 1
$$;

-- Lokasi di sampah tidak dapat dipakai absen.
create or replace function public.geo_verify(g jsonb, emp public.employees, must_inside boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.locations; d float8; s jsonb;
begin
  if g is null then raise exception 'Data lokasi wajib dikirim.'; end if;
  if coalesce((g ->> 'simulated')::boolean, false) or coalesce((g ->> 'photoSimulated')::boolean, false) then
    raise exception 'Lokasi atau foto simulasi tidak diizinkan.';
  end if;
  select data into s from public.settings where id = 1;
  if coalesce((s ->> 'selfieRequired')::boolean, true) and coalesce(g ->> 'photo', '') = '' then
    raise exception 'Foto selfie wajib diambil sebelum absen.';
  end if;
  if coalesce(g ->> 'photo', '') <> '' and (g ->> 'photo') not like ('sb:selfies/' || emp.id || '/%') then
    raise exception 'Foto selfie tidak valid. Ambil ulang foto.';
  end if;
  if (g ->> 'lat') is null or (g ->> 'lng') is null then raise exception 'Koordinat GPS wajib dikirim.'; end if;
  select * into l from public.locations where id = g ->> 'locationId' and active and deleted_at is null and id = any(emp.location_ids);
  if l.id is null then raise exception 'Lokasi absensi tersebut tidak ditugaskan kepada Anda.'; end if;
  d := public.haversine((g ->> 'lat')::float8, (g ->> 'lng')::float8, l.lat, l.lng);
  if must_inside and d > l.radius then
    raise exception 'Anda berada % m dari %. Radius yang diizinkan % m. Absensi tidak disimpan.', round(d), l.name, l.radius;
  end if;
  return g || jsonb_build_object('at', now(), 'distance', round(d), 'valid', d <= l.radius, 'manual', false);
end $$;

/* ---------- RLS ---------- */
do $$
declare t text;
begin
  foreach t in array array['employees','departments','positions','shifts','locations','holidays','announcements','payroll'] loop
    execute format('drop policy if exists trash_hide on public.%I', t);
    execute format('drop policy if exists trash_lock on public.%I', t);
    execute format('drop policy if exists no_delete on public.%I', t);
    execute format('drop policy if exists no_insert_trashed on public.%I', t);
    -- Data di sampah hanya terlihat oleh Super Admin.
    execute format('create policy trash_hide on public.%I as restrictive for select to authenticated using (deleted_at is null or public.is_superadmin())', t);
    -- Data di sampah tidak dapat diubah, dan kolom sampah tidak dapat diisi langsung.
    execute format('create policy trash_lock on public.%I as restrictive for update to authenticated using (deleted_at is null) with check (deleted_at is null and deleted_by is null and deleted_meta is null)', t);
    execute format('create policy no_insert_trashed on public.%I as restrictive for insert to authenticated with check (deleted_at is null and deleted_by is null and deleted_meta is null)', t);
    -- Hapus hanya lewat trash_purge().
    execute format('create policy no_delete on public.%I as restrictive for delete to authenticated using (false)', t);
  end loop;
  -- Data milik karyawan yang ada di sampah ikut disembunyikan.
  foreach t in array array['attendance','requests','payroll_records'] loop
    execute format('drop policy if exists trash_hide on public.%I', t);
    execute format('create policy trash_hide on public.%I as restrictive for select to authenticated using (public.emp_live(employee_id))', t);
  end loop;
end $$;
drop policy if exists trash_hide on public.profiles;
create policy trash_hide on public.profiles as restrictive for select to authenticated
  using (employee_id is null or public.emp_live(employee_id) or public.is_superadmin());

/* ---------- RPC Tempat Sampah (khusus Super Admin) ---------- */
create or replace function public.trash_table(kind text) returns text language sql immutable set search_path = '' as $$
  select case when kind in ('employees','departments','positions','shifts','locations','holidays','announcements','payroll') then kind end
$$;

-- Matikan trigger penjaga per baris selama aksi Super Admin berjalan (identitas dikembalikan di akhir tiap RPC).
-- Trigger penjaga melewati pemeriksaan bila auth.uid() kosong.
create or replace function public.trash_begin() returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if not public.is_superadmin() then raise exception 'Hanya Super Admin yang dapat menghapus atau memulihkan data.'; end if;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return uid;
end $$;

create or replace function public.trash_audit(uid uuid, act text, kind text, item text, label text) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit (id, at, actor, actor_id, action, object, summary)
  values ('aud-' || replace(gen_random_uuid()::text, '-', ''), now(),
    coalesce((select coalesce(e.name, p.username) from public.profiles p left join public.employees e on e.id = p.employee_id where p.id = uid), 'Super Admin'),
    uid, act, label, kind || ' ' || item)
$$;

create or replace function public.trash_label(kind text, item text) returns text language plpgsql stable security definer set search_path = '' as $$
declare r text;
begin
  execute format('select %s from public.%I where id = $1',
    case kind when 'payroll' then '''Penggajian '' || period' when 'announcements' then 'title' else 'name' end, kind)
  into r using item;
  return r;
end $$;

create or replace function public.trash_move(kind text, item text) returns void language plpgsql security definer set search_path = '' as $$
declare
  t text := public.trash_table(kind); uid uuid; n int; meta jsonb; who text; label text;
  claims text := current_setting('request.jwt.claims', true); sub text := current_setting('request.jwt.claim.sub', true);
begin
  if t is null then raise exception 'Jenis data tidak dikenal.'; end if;
  if not public.is_superadmin() then raise exception 'Hanya Super Admin yang dapat menghapus data.'; end if;
  execute format('select count(*) from public.%I where id = $1 and deleted_at is null', t) into n using item;
  if n = 0 then raise exception 'Data tidak ditemukan atau sudah ada di Tempat Sampah.'; end if;

  if kind = 'employees' then
    if item = public.my_emp() then raise exception 'Anda tidak dapat menghapus data diri sendiri.'; end if;
    if exists (select 1 from public.profiles where employee_id = item and 'superadmin' = any(roles)) then
      raise exception 'Akun Super Admin tidak dapat dihapus. Cabut role Super Admin terlebih dahulu.';
    end if;
  elsif kind in ('departments', 'positions', 'shifts') then
    execute format('select count(*) from public.employees where deleted_at is null and %I = $1',
      case kind when 'departments' then 'dept_id' when 'positions' then 'pos_id' else 'shift_id' end) into n using item;
    if n > 0 then raise exception 'Masih dipakai % karyawan. Pindahkan karyawan tersebut terlebih dahulu.', n; end if;
  end if;

  label := public.trash_label(kind, item);
  uid := public.trash_begin();
  who := coalesce((select coalesce(e.name, p.username) from public.profiles p left join public.employees e on e.id = p.employee_id where p.id = uid), 'Super Admin');

  if kind = 'employees' then
    -- Bawahan dilepas dari atasan ini; dikembalikan saat dipulihkan.
    select jsonb_build_object('subordinates', coalesce(jsonb_agg(id), '[]')) into meta from public.employees where supervisor_id = item;
    update public.employees set supervisor_id = null where supervisor_id = item;
  elsif kind = 'locations' then
    select jsonb_build_object('employees', coalesce(jsonb_agg(id), '[]')) into meta from public.employees where item = any(location_ids);
    update public.employees set location_ids = array_remove(location_ids, item) where item = any(location_ids);
  end if;

  execute format('update public.%I set deleted_at = now(), deleted_by = $2, deleted_meta = $3 where id = $1', t) using item, who, meta;
  perform public.trash_audit(uid, 'Pindahkan ke Tempat Sampah', kind, item, label);
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(sub, ''), true);
end $$;

create or replace function public.trash_restore(kind text, item text) returns void language plpgsql security definer set search_path = '' as $$
declare t text := public.trash_table(kind); uid uuid; meta jsonb; n int;
  claims text := current_setting('request.jwt.claims', true); sub text := current_setting('request.jwt.claim.sub', true);
begin
  if t is null then raise exception 'Jenis data tidak dikenal.'; end if;
  if not public.is_superadmin() then raise exception 'Hanya Super Admin yang dapat memulihkan data.'; end if;
  execute format('select count(*), max(deleted_meta::text)::jsonb from public.%I where id = $1 and deleted_at is not null', t) into n, meta using item;
  if n = 0 then raise exception 'Data tidak ada di Tempat Sampah.'; end if;
  if kind = 'holidays' and exists (select 1 from public.holidays h where h.deleted_at is null
      and h.date = (select date from public.holidays where id = item)) then
    raise exception 'Sudah ada hari libur lain di tanggal yang sama.';
  end if;
  if kind = 'employees' and exists (select 1 from public.employees x, public.employees o where o.id = item and x.deleted_at is null
      and (lower(x.nik) = lower(o.nik) or lower(x.email) = lower(o.email))) then
    raise exception 'ID karyawan atau email ini sudah dipakai karyawan lain. Ubah dulu data karyawan tersebut.';
  end if;
  if kind = 'payroll' and exists (select 1 from public.payroll p where p.deleted_at is null
      and p.period = (select period from public.payroll where id = item)) then
    raise exception 'Sudah ada periode penggajian lain untuk bulan yang sama.';
  end if;

  uid := public.trash_begin();
  if kind = 'employees' then
    update public.employees set supervisor_id = item
    where supervisor_id is null and id in (select jsonb_array_elements_text(coalesce(meta -> 'subordinates', '[]')));
  elsif kind = 'locations' then
    update public.employees set location_ids = location_ids || item
    where not (item = any(location_ids)) and id in (select jsonb_array_elements_text(coalesce(meta -> 'employees', '[]')));
  end if;
  execute format('update public.%I set deleted_at = null, deleted_by = null, deleted_meta = null where id = $1', t) using item;
  perform public.trash_audit(uid, 'Pulihkan dari Tempat Sampah', kind, item, public.trash_label(kind, item));
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(sub, ''), true);
end $$;

create or replace function public.trash_purge(kind text, item text) returns void language plpgsql security definer set search_path = '' as $$
declare t text := public.trash_table(kind); uid uuid; n int; label text; usr uuid;
  claims text := current_setting('request.jwt.claims', true); sub text := current_setting('request.jwt.claim.sub', true);
begin
  if t is null then raise exception 'Jenis data tidak dikenal.'; end if;
  if not public.is_superadmin() then raise exception 'Hanya Super Admin yang dapat menghapus permanen.'; end if;
  execute format('select count(*) from public.%I where id = $1 and deleted_at is not null', t) into n using item;
  if n = 0 then raise exception 'Pindahkan data ke Tempat Sampah terlebih dahulu.'; end if;
  label := public.trash_label(kind, item);
  uid := public.trash_begin();

  if kind = 'employees' then
    select id into usr from public.profiles where employee_id = item;
    delete from public.payroll_records where employee_id = item;
    delete from public.attendance where employee_id = item;
    update public.requests set approver_id = null where approver_id = item;
    delete from public.requests where employee_id = item;
    update public.employees set supervisor_id = null where supervisor_id = item;
    if usr is not null then delete from auth.users where id = usr; end if; -- profil, PIN, notifikasi ikut terhapus
  elsif kind = 'departments' then
    update public.employees set dept_id = null where dept_id = item;
  elsif kind = 'positions' then
    update public.employees set pos_id = null where pos_id = item;
  elsif kind = 'shifts' then
    update public.employees set shift_id = null where shift_id = item;
    update public.attendance set shift_id = null where shift_id = item;
  elsif kind = 'locations' then
    update public.employees set location_ids = array_remove(location_ids, item) where item = any(location_ids);
  end if;
  execute format('delete from public.%I where id = $1', t) using item;
  perform public.trash_audit(uid, 'Hapus permanen', kind, item, label);
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(sub, ''), true);
end $$;

revoke execute on function public.is_superadmin(), public.emp_live(text), public.trash_table(text), public.trash_begin(),
  public.trash_audit(uuid, text, text, text, text), public.trash_label(text, text),
  public.trash_move(text, text), public.trash_restore(text, text), public.trash_purge(text, text) from public, anon;
revoke execute on function public.trash_begin(), public.trash_audit(uuid, text, text, text, text), public.trash_label(text, text),
  public.trash_table(text) from authenticated;
grant execute on function public.is_superadmin(), public.emp_live(text),
  public.trash_move(text, text), public.trash_restore(text, text), public.trash_purge(text, text) to authenticated;
