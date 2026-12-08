-- HR (payroll.manage) boleh menyimpan kunci komponen gaji baru: cara hitung denda telat, jam kerja per hari, dan upah lembur per jam.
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
  raise exception 'Akses ditolak: pengaturan sistem hanya untuk Super Admin.';
end $$;
revoke execute on function public.settings_guard() from public, anon, authenticated;
