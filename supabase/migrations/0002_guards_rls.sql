-- Aturan bisnis di server + Row Level Security.
-- Klien boleh menulis langsung ke tabel, tetapi trigger memastikan:
--   * jam absen memakai jam server, lokasi dicek ulang (geofence), foto simulasi ditolak;
--   * karyawan hanya mengubah kolom yang menjadi haknya;
--   * alur status pengajuan & penggajian tidak dapat dilompati.

alter table public.wa_outbox add column created_by uuid default auth.uid();

/* ---------- Kolom yang berubah antara OLD dan NEW ---------- */
create or replace function public.changed_cols(n jsonb, o jsonb) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(k), '{}') from (
    select key k from jsonb_each(n) union select key from jsonb_each(o)
  ) x where k <> 'updated_at' and (n -> k) is distinct from (o -> k)
$$;

/* ---------- Geofence & validasi data lokasi absen ---------- */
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
  select * into l from public.locations where id = g ->> 'locationId' and active and id = any(emp.location_ids);
  if l.id is null then raise exception 'Lokasi absensi tersebut tidak ditugaskan kepada Anda.'; end if;
  d := public.haversine((g ->> 'lat')::float8, (g ->> 'lng')::float8, l.lat, l.lng);
  if must_inside and d > l.radius then
    raise exception 'Anda berada % m dari %. Radius yang diizinkan % m. Absensi tidak disimpan.', round(d), l.name, l.radius;
  end if;
  return g || jsonb_build_object('at', now(), 'distance', round(d), 'valid', d <= l.radius, 'manual', false);
end $$;

/* ---------- Absensi ---------- */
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
    if not (extract(dow from lnow)::int = any(sh.days)) or exists (select 1 from public.holidays h where h.date = lnow::date) then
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
    allowed := coalesce(public.to_min(sh.break_end) - public.to_min(sh.break_start), 0);
    new.break_over := case when used - allowed > coalesce(sh.break_tol, 0) then used - allowed else 0 end;
  else
    new.break_over := old.break_over;
  end if;
  new.review := old.review or new.review;
  return new;
end $$;
create trigger attendance_guard before insert or update on public.attendance for each row execute function public.attendance_guard();

/* ---------- Pengajuan ---------- */
create or replace function public.requests_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare me text; sup text; ap text; decider boolean;
begin
  if auth.uid() is null then return new; end if;
  me := public.my_emp();
  if tg_op = 'INSERT' then
    if me is null or new.employee_id is distinct from me then raise exception 'Pengajuan hanya dapat dibuat untuk diri sendiri.'; end if;
    if new.attachment is not null and coalesce(new.attachment ->> 'path', '') not like ('attachments/' || me || '/%') then
      raise exception 'Lampiran tidak valid.';
    end if;
    new.status := 'Menunggu Persetujuan';
    new.created_at := now();
    -- Approver otomatis: atasan langsung yang aktif, jika tidak ada → Admin/HR aktif.
    select e.supervisor_id into sup from public.employees e where e.id = me;
    select x.id into ap from public.employees x where x.id = sup and x.active and x.id <> me;
    if ap is null then
      select x.id into ap from public.profiles p join public.employees x on x.id = p.employee_id
      where p.active and x.active and 'admin' = any(p.roles) and x.id <> me order by x.nik limit 1;
    end if;
    new.approver_id := ap;
    return new;
  end if;

  if new.employee_id <> old.employee_id or new.type <> old.type or new."start" <> old."start" or new."end" <> old."end"
     or new.created_at <> old.created_at or new.start_time <> old.start_time or new.end_time <> old.end_time
     or new.correction is distinct from old.correction or new.attachment is distinct from old.attachment
     or new.approver_id is distinct from old.approver_id then
    raise exception 'Data pokok pengajuan tidak dapat diubah.';
  end if;
  decider := old.employee_id is distinct from me and (public.has_perm('request.manageAll')
    or (public.has_perm('request.approve') and (old.approver_id = me or public.is_my_team(old.employee_id))));
  if decider then
    if old.status <> 'Menunggu Persetujuan' then raise exception 'Pengajuan ini sudah diputuskan.'; end if;
    if new.status not in ('Disetujui', 'Ditolak', 'Perlu Revisi') then raise exception 'Keputusan tidak valid.'; end if;
    if new.reason <> old.reason then raise exception 'Alasan pengajuan tidak dapat diubah oleh approver.'; end if;
    return new;
  end if;
  if old.employee_id = me then
    if new.status = 'Dibatalkan' and old.status in ('Menunggu Persetujuan', 'Perlu Revisi') and new.reason = old.reason then return new; end if;
    if new.status = 'Menunggu Persetujuan' and old.status = 'Perlu Revisi' then return new; end if;
    raise exception 'Perubahan pengajuan tidak diizinkan.';
  end if;
  raise exception 'Anda tidak berwenang mengubah pengajuan ini.';
end $$;
create trigger requests_guard before insert or update on public.requests for each row execute function public.requests_guard();

/* ---------- Karyawan ---------- */
create or replace function public.employees_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare ch text[]; ok text[] := '{}';
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if not public.has_perm('employee.manage') then raise exception 'Akses ditolak.'; end if;
    if not public.has_perm('payroll.manage') and (new.base <> 0 or new.allowance <> 0 or new.bank <> '') then
      raise exception 'Hanya Payroll yang dapat mengisi data gaji.';
    end if;
    return new;
  end if;
  ch := public.changed_cols(to_jsonb(new), to_jsonb(old));
  if old.id = public.my_emp() then ok := ok || array['email', 'phone', 'address']; end if;
  if public.has_perm('location.manage') then ok := ok || array['location_ids']; end if;
  if public.has_perm('shift.manage') then ok := ok || array['shift_id']; end if;
  if public.has_perm('employee.manage') then
    ok := ok || array['nik', 'name', 'email', 'phone', 'address', 'dept_id', 'pos_id', 'supervisor_id', 'join_date',
                      'emp_status', 'active', 'shift_id', 'location_ids', 'leave_quota'];
  end if;
  if public.has_perm('payroll.manage') then ok := ok || array['base', 'allowance', 'bank']; end if;
  if not ch <@ ok then raise exception 'Akses ditolak: Anda tidak boleh mengubah %.', array_to_string(array(select unnest(ch) except select unnest(ok)), ', '); end if;
  if 'active' = any(ch) and old.id = public.my_emp() then raise exception 'Anda tidak dapat menonaktifkan akun sendiri.'; end if;
  return new;
end $$;
create trigger employees_guard before insert or update on public.employees for each row execute function public.employees_guard();

/* ---------- Profil akun ---------- */
create or replace function public.profiles_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare ch text[]; diff text[];
begin
  if auth.uid() is null then return new; end if;
  ch := public.changed_cols(to_jsonb(new), to_jsonb(old));
  if ch && array['id', 'username', 'email', 'employee_id'] then raise exception 'Identitas akun tidak dapat diubah.'; end if;
  if 'roles' = any(ch) then
    if not (public.has_perm('employee.manage') or public.has_perm('settings.manage')) then raise exception 'Akses ditolak.'; end if;
    diff := array(select unnest(new.roles) except select unnest(old.roles)) || array(select unnest(old.roles) except select unnest(new.roles));
    if diff && array['admin', 'payroll', 'superadmin'] and not public.has_perm('settings.manage') then
      raise exception 'Hanya Super Admin yang dapat mengubah role Admin, Payroll, atau Super Admin.';
    end if;
    if old.id = auth.uid() and 'superadmin' = any(old.roles) and not 'superadmin' = any(new.roles) then
      raise exception 'Anda tidak dapat mencabut role Super Admin dari akun sendiri.';
    end if;
    if cardinality(new.roles) = 0 then raise exception 'Akun harus memiliki minimal satu role.'; end if;
    if not new.roles <@ array['employee', 'approver', 'admin', 'payroll', 'superadmin'] then raise exception 'Role tidak valid.'; end if;
  end if;
  if 'active' = any(ch) then
    if not public.has_perm('employee.manage') then raise exception 'Akses ditolak.'; end if;
    if old.id = auth.uid() then raise exception 'Anda tidak dapat menonaktifkan akun sendiri.'; end if;
  end if;
  if ch && array['devices', 'prefs'] and old.id <> auth.uid() then raise exception 'Akses ditolak.'; end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function public.profiles_guard();

/* ---------- Pengaturan ---------- */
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
  if public.has_perm('payroll.manage') and ch <@ array['lateFine', 'bpjsRate', 'taxRate', 'overtimeRate', 'monthHours', 'monthDays', 'otMaxH', 'otMinM'] then
    return new;
  end if;
  raise exception 'Akses ditolak: pengaturan sistem hanya untuk Super Admin.';
end $$;
create trigger settings_guard before update on public.settings for each row execute function public.settings_guard();

/* ---------- Penggajian ---------- */
create or replace function public.payroll_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then new.status := 'Draft'; return new; end if;
  if tg_op = 'DELETE' then
    if old.status <> 'Draft' then raise exception 'Hanya periode Draft yang dapat dihapus.'; end if;
    return old;
  end if;
  if new.period <> old.period then raise exception 'Periode tidak dapat diubah.'; end if;
  if new.status <> old.status and not (
       (old.status = 'Draft' and new.status = 'Dalam Pemeriksaan') or
       (old.status = 'Dalam Pemeriksaan' and new.status in ('Draft', 'Disetujui')) or
       (old.status = 'Disetujui' and new.status = 'Diterbitkan') or
       (old.status = 'Diterbitkan' and new.status = 'Dibayar')) then
    raise exception 'Status tidak dapat diubah dari % ke %.', old.status, new.status;
  end if;
  return new;
end $$;
create trigger payroll_guard before insert or update or delete on public.payroll for each row execute function public.payroll_guard();

create or replace function public.payroll_records_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare st text;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select status into st from public.payroll where id = coalesce(new.payroll_id, old.payroll_id);
  if st not in ('Draft', 'Dalam Pemeriksaan') and tg_op <> 'DELETE' then raise exception 'Data penggajian sudah dikunci.'; end if;
  return coalesce(new, old);
end $$;
create trigger payroll_records_guard before insert or update or delete on public.payroll_records for each row execute function public.payroll_records_guard();

/* ---------- Audit: pelaku & waktu dari server, tidak dapat diubah ---------- */
create or replace function public.audit_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  new.actor_id := auth.uid();
  new.at := now();
  new.actor := coalesce((select coalesce(e.name, p.username) from public.profiles p left join public.employees e on e.id = p.employee_id where p.id = auth.uid()), 'Sistem');
  return new;
end $$;
create trigger audit_guard before insert on public.audit for each row execute function public.audit_guard();

/* ---------- Row Level Security ---------- */
do $$
declare t text;
begin
  foreach t in array array['settings','departments','positions','locations','shifts','holidays','employees','profiles','credentials',
    'login_attempts','attendance','requests','payroll','payroll_records','announcements','notifications','audit','wa_outbox'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Data referensi: dibaca semua pengguna yang login.
create policy read_all on public.settings for select to authenticated using (true);
create policy write_settings on public.settings for update to authenticated
  using (public.has_perm('settings.manage') or public.has_perm('payroll.manage'));

create policy read_all on public.departments for select to authenticated using (true);
create policy write_org on public.departments for all to authenticated using (public.has_perm('org.manage')) with check (public.has_perm('org.manage'));
create policy read_all on public.positions for select to authenticated using (true);
create policy write_org on public.positions for all to authenticated using (public.has_perm('org.manage')) with check (public.has_perm('org.manage'));
create policy read_all on public.locations for select to authenticated using (true);
create policy write_loc on public.locations for all to authenticated using (public.has_perm('location.manage')) with check (public.has_perm('location.manage'));
create policy read_all on public.shifts for select to authenticated using (true);
create policy write_shift on public.shifts for all to authenticated using (public.has_perm('shift.manage')) with check (public.has_perm('shift.manage'));
create policy read_all on public.holidays for select to authenticated using (true);
create policy write_holiday on public.holidays for all to authenticated using (public.has_perm('shift.manage')) with check (public.has_perm('shift.manage'));

-- Karyawan: data lengkap hanya diri sendiri & staf admin. Nama rekan kerja lewat directory().
create policy read_emp on public.employees for select to authenticated using (id = public.my_emp() or public.staff_view());
create policy insert_emp on public.employees for insert to authenticated with check (public.has_perm('employee.manage'));
create policy update_emp on public.employees for update to authenticated using (
  id = public.my_emp() or public.has_perm('employee.manage') or public.has_perm('location.manage')
  or public.has_perm('shift.manage') or public.has_perm('payroll.manage'));

create policy read_profile on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_perm('employee.manage') or public.has_perm('settings.manage'));
create policy update_profile on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_perm('employee.manage') or public.has_perm('settings.manage'));

create policy read_att on public.attendance for select to authenticated using (
  employee_id = public.my_emp() or public.has_perm('attendance.manage') or public.has_perm('report.view')
  or public.has_perm('dashboard.view') or public.has_perm('payroll.manage')
  or (public.has_perm('request.approve') and public.is_my_team(employee_id)));
create policy insert_att on public.attendance for insert to authenticated with check (
  employee_id = public.my_emp() or public.has_perm('attendance.manage') or public.has_perm('request.manageAll')
  or (public.has_perm('request.approve') and public.is_my_team(employee_id)));
create policy update_att on public.attendance for update to authenticated using (
  employee_id = public.my_emp() or public.has_perm('attendance.manage') or public.has_perm('request.manageAll')
  or (public.has_perm('request.approve') and public.is_my_team(employee_id)));

create policy read_req on public.requests for select to authenticated using (
  employee_id = public.my_emp() or approver_id = public.my_emp() or public.has_perm('request.manageAll')
  or public.has_perm('report.view') or public.has_perm('payroll.manage')
  or (public.has_perm('request.approve') and public.is_my_team(employee_id)));
create policy insert_req on public.requests for insert to authenticated with check (employee_id = public.my_emp());
create policy update_req on public.requests for update to authenticated using (
  employee_id = public.my_emp() or approver_id = public.my_emp() or public.has_perm('request.manageAll')
  or (public.has_perm('request.approve') and public.is_my_team(employee_id)));

create policy payroll_staff on public.payroll for all to authenticated using (public.has_perm('payroll.manage')) with check (public.has_perm('payroll.manage'));
create policy payroll_published on public.payroll for select to authenticated using (status in ('Diterbitkan', 'Dibayar'));
create policy records_staff on public.payroll_records for all to authenticated using (public.has_perm('payroll.manage')) with check (public.has_perm('payroll.manage'));
create policy records_own on public.payroll_records for select to authenticated using (
  employee_id = public.my_emp() and exists (select 1 from public.payroll p where p.id = payroll_id and p.status in ('Diterbitkan', 'Dibayar')));

create policy read_ann on public.announcements for select to authenticated using (
  target = 'all' or public.has_perm('announcement.manage')
  or target = (select e.dept_id from public.employees e where e.id = public.my_emp()));
create policy write_ann on public.announcements for all to authenticated
  using (public.has_perm('announcement.manage')) with check (public.has_perm('announcement.manage'));

create policy own_notif on public.notifications for select to authenticated using (user_id = auth.uid());
create policy read_notif on public.notifications for update to authenticated using (user_id = auth.uid());
create policy send_notif on public.notifications for insert to authenticated with check (true);

create policy read_audit on public.audit for select to authenticated using (public.has_perm('audit.view') or public.has_perm('report.view'));
create policy write_audit on public.audit for insert to authenticated with check (true);

create policy wa_insert on public.wa_outbox for insert to authenticated with check (true);
create policy wa_read on public.wa_outbox for select to authenticated using (public.has_perm('settings.manage') or created_by = auth.uid());
create policy wa_update on public.wa_outbox for update to authenticated using (public.has_perm('settings.manage') or created_by = auth.uid());
create policy wa_delete on public.wa_outbox for delete to authenticated using (public.has_perm('settings.manage'));

/* ---------- Penyimpanan berkas: selfie & lampiran (privat) ---------- */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('selfies', 'selfies', false, 400000, array['image/jpeg']),
  ('attachments', 'attachments', false, 2097152, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy selfie_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'selfies' and (storage.foldername(name))[1] = public.my_emp());
create policy selfie_read on storage.objects for select to authenticated using (
  bucket_id = 'selfies' and ((storage.foldername(name))[1] = public.my_emp() or public.has_perm('attendance.manage')
    or public.has_perm('dashboard.view') or (public.has_perm('request.approve') and public.is_my_team((storage.foldername(name))[1]))));
create policy attach_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = public.my_emp());
create policy attach_read on storage.objects for select to authenticated using (
  bucket_id = 'attachments' and ((storage.foldername(name))[1] = public.my_emp() or public.has_perm('request.manageAll')
    or public.has_perm('report.view') or (public.has_perm('request.approve') and public.is_my_team((storage.foldername(name))[1]))
    or exists (select 1 from public.requests r where r.approver_id = public.my_emp() and r.attachment ->> 'path' = 'attachments/' || name)));

-- Fungsi bantu tidak perlu dipanggil anon.
revoke execute on function public.has_perm(text), public.my_emp(), public.is_my_team(text), public.staff_view() from anon;
