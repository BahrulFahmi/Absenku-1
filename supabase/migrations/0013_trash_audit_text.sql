-- Audit Tempat Sampah: tampilkan nama bulan penggajian dan jenis data yang mudah dibaca, bukan kode/ID internal.
create or replace function public.trash_label(kind text, item text) returns text language plpgsql stable security definer set search_path = '' as $$
declare r text; p text;
begin
  if kind = 'payroll' then
    select period into p from public.payroll where id = item;
    if p is null then return null; end if;
    return 'Penggajian ' || (array['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'])[split_part(p, '-', 2)::int]
      || ' ' || split_part(p, '-', 1);
  end if;
  execute format('select %s from public.%I where id = $1', case kind when 'announcements' then 'title' else 'name' end, kind)
  into r using item;
  return r;
end $$;

create or replace function public.trash_audit(uid uuid, act text, kind text, item text, label text) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit (id, at, actor, actor_id, action, object, summary)
  values ('aud-' || replace(gen_random_uuid()::text, '-', ''), now(),
    coalesce((select e.name from public.profiles p join public.employees e on e.id = p.employee_id where p.id = uid), 'Super Admin'),
    uid, act, label,
    case kind when 'employees' then 'Karyawan' when 'departments' then 'Departemen' when 'positions' then 'Jabatan'
      when 'shifts' then 'Shift' when 'locations' then 'Lokasi absensi' when 'holidays' then 'Hari libur'
      when 'announcements' then 'Pengumuman' when 'payroll' then 'Periode penggajian' else kind end)
$$;
revoke execute on function public.trash_audit(uuid, text, text, text, text), public.trash_label(text, text) from public, anon, authenticated;
