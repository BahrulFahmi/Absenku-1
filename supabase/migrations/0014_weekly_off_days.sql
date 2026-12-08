-- Hari libur mingguan diatur perusahaan (settings.data):
--   offMode 'serentak' + offDays (0 = Minggu)  -> check-in ditolak di hari libur serentak;
--   offMode 'bergilir' + offPerWeek             -> check-in boleh setiap hari, hari libur dihitung dari hari pertama tidak absen.
-- Tanpa offDays (data lama) tetap memakai hari kerja per shift.
create or replace function public.attendance_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  me text; s jsonb; lnow timestamp; nmin int; e public.employees; sh public.shifts; used int; allowed int; lm int;
begin
  if auth.uid() is null or public.has_perm('attendance.manage') then return new; end if;
  me := public.my_emp();
  if new.employee_id is distinct from me then
    -- Atasan menerapkan koreksi absensi yang ia setujui untuk anggota timnya.
    if public.has_perm('request.manageAll') or (public.has_perm('request.approve') and public.is_my_team(new.employee_id)) then
      new.corrected := true;
      return new;
    end if;
    raise exception 'Akses ditolak: data absensi milik karyawan lain.';
  end if;

  select data into s from public.settings where id = 1;
  lnow := now() at time zone public.app_tz();
  nmin := extract(hour from lnow)::int * 60 + extract(minute from lnow)::int;
  select * into e from public.employees where id = me;
  if not e.active then raise exception 'Akun tidak aktif.'; end if;

  if tg_op = 'INSERT' then
    if new.date <> lnow::date then raise exception 'Absen hanya dapat dilakukan untuk hari ini.'; end if;
    select * into sh from public.shifts where id = e.shift_id;
    if sh.id is null then raise exception 'Anda belum memiliki jadwal kerja. Hubungi admin.'; end if;
    if exists (select 1 from public.holidays h where h.date = lnow::date) then
      raise exception 'Hari ini hari libur.';
    end if;
    if coalesce(s ->> 'offMode', '') = 'bergilir' then
      null; -- libur bergilir: boleh absen setiap hari
    elsif jsonb_typeof(s -> 'offDays') = 'array' then
      if (s -> 'offDays') @> to_jsonb(extract(dow from lnow)::int) then raise exception 'Hari ini hari libur.'; end if;
    elsif not (extract(dow from lnow)::int = any(sh.days)) then
      raise exception 'Hari ini bukan hari kerja sesuai jadwal Anda.';
    end if;
    if nmin < public.to_min(sh.open) then raise exception 'Check-in baru dibuka pukul %.', sh.open; end if;
    if nmin > public.to_min(sh.close) then raise exception 'Batas check-in pukul % sudah lewat. Ajukan koreksi absensi.', sh.close; end if;
    new.check_in := public.geo_verify(new.check_in, e, true);
    new.check_out := null; new.break_start := null; new.break_end := null; new.break_over := 0;
    new.shift_id := sh.id; new.corrected := false; new.internal_note := null; new.early_min := 0;
    lm := nmin - public.to_min(sh.start);
    new.late_min := case when lm > sh.tolerance then lm else 0 end;
    new.status := case when lm > sh.tolerance then 'Terlambat' else 'Hadir' end;
    new.review := coalesce((new.check_in ->> 'accuracy')::numeric, 0) > coalesce((s ->> 'accuracyLimit')::numeric, 100);
    return new;
  end if;

  -- UPDATE oleh pemilik: hanya check-out, istirahat, dan catatan.
  if new.check_in is distinct from old.check_in or new.date <> old.date or new.employee_id <> old.employee_id
     or new.status <> old.status or new.late_min <> old.late_min or new.corrected <> old.corrected
     or new.internal_note is distinct from old.internal_note or new.shift_id is distinct from old.shift_id then
    raise exception 'Data check-in tidak dapat diubah. Ajukan koreksi absensi.';
  end if;
  select * into sh from public.shifts where id = old.shift_id;
  if old.check_out is not null and new.check_out is distinct from old.check_out then
    raise exception 'Anda sudah check-out.';
  end if;
  if old.check_out is null and new.check_out is not null then
    if old.date <> lnow::date then raise exception 'Check-out hanya untuk absensi hari ini.'; end if;
    new.check_out := public.geo_verify(new.check_out, e, coalesce((s ->> 'checkoutInRadius')::boolean, true));
    lm := public.to_min(sh."end") - nmin;
    new.early_min := case when lm > coalesce(sh.early_tol, 0) then lm else 0 end;
    if coalesce((new.check_out ->> 'accuracy')::numeric, 0) > coalesce((s ->> 'accuracyLimit')::numeric, 100) then new.review := true; end if;
  else
    new.early_min := old.early_min;
  end if;
  if new.break_start is distinct from old.break_start then
    if old.break_start is not null then raise exception 'Istirahat sudah dimulai.'; end if;
    if old.check_out is not null then raise exception 'Anda sudah check-out hari ini.'; end if;
    new.break_start := now();
  end if;
  if new.break_end is distinct from old.break_end then
    if old.break_end is not null then raise exception 'Istirahat sudah selesai.'; end if;
    if new.break_start is null then raise exception 'Istirahat belum dimulai.'; end if;
    new.break_end := now();
    used := round(extract(epoch from new.break_end - new.break_start) / 60);
    allowed := coalesce(sh.break_min, 0);
    new.break_over := case when used - allowed > coalesce(sh.break_tol, 0) then used - allowed else 0 end;
  else
    new.break_over := old.break_over;
  end if;
  new.review := old.review or new.review;
  return new;
end $$;
revoke execute on function public.attendance_guard() from public, anon, authenticated;

create or replace function public.settings_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare ch text[];
begin
  if auth.uid() is null then return new; end if;
  if public.has_perm('settings.manage') then
    new.role_perms := jsonb_set(new.role_perms, '{superadmin}', old.role_perms -> 'superadmin');
    return new;
  end if;
  if new.role_perms is distinct from old.role_perms then raise exception 'Akses ditolak.'; end if;
  ch := public.changed_cols(new.data, old.data);
  if public.has_perm('payroll.manage') and ch <@ array['lateFine', 'lateMode', 'lateBlock', 'bpjsRate', 'taxRate', 'overtimeRate', 'otMode', 'otPay',
    'dayHours', 'monthHours', 'monthDays', 'otMaxH', 'otMinM'] then
    return new;
  end if;
  if public.has_perm('shift.manage') and ch <@ array['offMode', 'offDays', 'offPerWeek'] then
    return new;
  end if;
  raise exception 'Akses ditolak: pengaturan sistem hanya untuk Super Admin.';
end $$;
revoke execute on function public.settings_guard() from public, anon, authenticated;

-- Bawaan: libur serentak hari Minggu.
update public.settings set data = data || '{"offMode": "serentak", "offDays": [0], "offPerWeek": 1}'::jsonb
where id = 1 and not (data ? 'offMode');
