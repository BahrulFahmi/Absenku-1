-- Pengaman: role_perms harus selalu memuat kelima role, dan data pengaturan inti tidak boleh hilang.
create or replace function public.settings_shape() returns trigger language plpgsql set search_path = '' as $$
begin
  if not (new.role_perms ?& array['employee', 'approver', 'admin', 'payroll', 'superadmin']) then
    raise exception 'Pengaturan role tidak lengkap. Perubahan ditolak.';
  end if;
  if not (new.data ?& array['tz', 'appName', 'lateFine', 'leaveQuota', 'sessionMin']) then
    raise exception 'Pengaturan sistem tidak lengkap. Perubahan ditolak.';
  end if;
  return new;
end $$;
create trigger settings_shape before update on public.settings for each row execute function public.settings_shape();
revoke execute on function public.settings_shape() from public, anon, authenticated;
