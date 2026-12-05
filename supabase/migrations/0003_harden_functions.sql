-- Fungsi trigger & internal tidak perlu dipanggil lewat API.
revoke execute on function public.attendance_guard(), public.audit_guard(), public.employees_guard(), public.payroll_guard(),
  public.payroll_records_guard(), public.profiles_guard(), public.requests_guard(), public.settings_guard(),
  public.geo_verify(jsonb, public.employees, boolean), public.app_tz()
  from public, anon, authenticated;
-- Dipakai policy RLS untuk pengguna yang login saja.
revoke execute on function public.has_perm(text), public.my_emp(), public.is_my_team(text), public.staff_view(),
  public.directory(), public.device_users(text) from public, anon;
grant execute on function public.has_perm(text), public.my_emp(), public.is_my_team(text), public.staff_view(),
  public.directory(), public.device_users(text) to authenticated;
