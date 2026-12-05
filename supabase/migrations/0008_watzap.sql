-- Integrasi WhatsApp lewat Watzap.id.
-- API key & number key disimpan di skema private (tidak terekspos API, tidak pernah dikirim ke browser).
-- Super Admin mengisinya dari menu WhatsApp; Edge Function wa-send membacanya dengan service role.
-- Nomor HP rekan kerja kini ikut di directory() agar notifikasi ke atasan dapat dikirim.

create table if not exists private.wa_secrets (
  id int primary key default 1 check (id = 1),
  provider text not null default 'watzap',
  api_key text not null,
  number_key text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- Simpan kunci Watzap (khusus pemegang izin settings.manage). Menandai settings.wa.connected.
create or replace function public.wa_secret_set(api_key text, number_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_perm('settings.manage') then raise exception 'Akses ditolak: hanya Super Admin yang dapat mengatur WhatsApp.'; end if;
  api_key := trim(coalesce(api_key, '')); number_key := trim(coalesce(number_key, ''));
  if length(api_key) < 8 or api_key ~ '\s' then raise exception 'API key Watzap tidak valid.'; end if;
  if length(number_key) < 8 or number_key ~ '\s' then raise exception 'Number key Watzap tidak valid.'; end if;
  insert into private.wa_secrets (id, provider, api_key, number_key, updated_at, updated_by)
  values (1, 'watzap', api_key, number_key, now(), auth.uid())
  on conflict (id) do update set api_key = excluded.api_key, number_key = excluded.number_key,
    updated_at = now(), updated_by = auth.uid();
  update public.settings set data = jsonb_set(data, '{wa}', coalesce(data -> 'wa', '{}'::jsonb)
    || jsonb_build_object('provider', 'watzap', 'connected', true, 'keyHint', right(number_key, 4)), true) where id = 1;
  insert into public.audit (id, action, object, summary)
  values ('aud-' || replace(gen_random_uuid()::text, '-', ''), 'Hubungkan WhatsApp', 'Watzap', 'Number key ••••' || right(number_key, 4));
end $$;

create or replace function public.wa_secret_clear() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_perm('settings.manage') then raise exception 'Akses ditolak: hanya Super Admin yang dapat mengatur WhatsApp.'; end if;
  delete from private.wa_secrets where id = 1;
  update public.settings set data = jsonb_set(data, '{wa}', coalesce(data -> 'wa', '{}'::jsonb)
    || jsonb_build_object('connected', false, 'keyHint', ''), true) where id = 1;
  insert into public.audit (id, action, object, summary)
  values ('aud-' || replace(gen_random_uuid()::text, '-', ''), 'Putuskan WhatsApp', 'Watzap', '-');
end $$;

-- Dibaca Edge Function wa-send saja.
create or replace function public.wa_secret_get() returns table (provider text, api_key text, number_key text)
language sql stable security definer set search_path = '' as $$
  select provider, api_key, number_key from private.wa_secrets where id = 1
$$;

revoke execute on function public.wa_secret_set(text, text), public.wa_secret_clear(), public.wa_secret_get() from public, anon, authenticated;
grant execute on function public.wa_secret_set(text, text), public.wa_secret_clear() to authenticated;
grant execute on function public.wa_secret_get() to service_role;

-- Nomor HP rekan kerja tersedia untuk semua pengguna yang login (dipakai notifikasi WA ke atasan).
drop function if exists public.directory();
create function public.directory() returns table (
  id text, nik text, name text, dept_id text, pos_id text, supervisor_id text, active boolean, shift_id text,
  user_id uuid, user_active boolean, is_hr boolean, phone text
) language sql stable security definer set search_path = '' as $$
  select e.id, e.nik, e.name, e.dept_id, e.pos_id, e.supervisor_id, e.active, e.shift_id,
         p.id, p.active, coalesce('admin' = any(p.roles), false), e.phone
  from public.employees e left join public.profiles p on p.employee_id = e.id
  where auth.uid() is not null and e.deleted_at is null
$$;
revoke execute on function public.directory() from public, anon;
grant execute on function public.directory() to authenticated;

create index if not exists wa_outbox_creator_at on public.wa_outbox (created_by, at desc);
