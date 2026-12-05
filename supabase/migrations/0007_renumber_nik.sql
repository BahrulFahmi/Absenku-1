-- Ubah ID semua karyawan (yang tidak di Tempat Sampah) ke format baru: awalan + nomor urut.
-- Urutan nomor mengikuti ID lama (angka diurutkan secara alami), jadi KRY-001 menjadi nomor 1, dst.
-- apply = false: hanya pratinjau. apply = true: simpan, catat audit. Butuh izin settings.manage + employee.manage.
create or replace function public.renumber_niks(prefix text, digits int, apply boolean default false)
returns table (emp_id text, name text, old_nik text, new_nik text)
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not (public.has_perm('settings.manage') and public.has_perm('employee.manage')) then
    raise exception 'Akses ditolak: hanya Super Admin yang dapat mengubah ID semua karyawan.';
  end if;
  prefix := coalesce(trim(prefix), '');
  if prefix !~ '^[A-Za-z0-9./_-]{0,12}$' then raise exception 'Awalan ID karyawan tidak valid.'; end if;
  if digits is null or digits < 1 or digits > 8 then raise exception 'Jumlah digit nomor ID 1–8.'; end if;

  create temp table if not exists renum (id text primary key, name text, old_nik text, new_nik text) on commit drop;
  truncate renum;
  insert into renum
  select e.id, e.name, e.nik,
    prefix || lpad((row_number() over (order by
      length(nullif(regexp_replace(e.nik, '\D', '', 'g'), '')) nulls last,
      nullif(regexp_replace(e.nik, '\D', '', 'g'), '') nulls last,
      e.join_date nulls last, e.nik))::text, digits, '0')
  from public.employees e where e.deleted_at is null;

  select count(*) into n from renum;
  if n >= power(10, digits) then
    raise exception 'Jumlah karyawan (%) melebihi % digit. Tambah jumlah digit.', n, digits;
  end if;

  if apply then
    -- Dua langkah agar tidak bentrok dengan indeks unik selama penggantian.
    update public.employees e set nik = '~renum~' || e.id from renum r where r.id = e.id and r.old_nik <> r.new_nik;
    update public.employees e set nik = r.new_nik from renum r where r.id = e.id and r.old_nik <> r.new_nik;
    update public.settings set data = data || jsonb_build_object('nikPrefix', prefix, 'nikDigits', digits) where id = 1;
    insert into public.audit (id, action, object, summary)
    values ('aud-' || replace(gen_random_uuid()::text, '-', ''), 'Ubah ID semua karyawan',
      'Format ' || prefix || repeat('0', digits),
      (select count(*) from renum r where r.old_nik <> r.new_nik) || ' ID karyawan diubah');
  end if;

  return query select r.id, r.name, r.old_nik, r.new_nik from renum r order by r.new_nik;
end $$;

revoke execute on function public.renumber_niks(text, int, boolean) from public, anon;
grant execute on function public.renumber_niks(text, int, boolean) to authenticated;
