-- Login cukup dengan PIN: setiap PIN unik per perusahaan.
-- PIN dicari lewat HMAC-SHA256 berkunci rahasia (kunci di skema private, tidak terekspos API),
-- lalu tetap diverifikasi dengan hash bcrypt.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.secrets (name text primary key, value text not null);
insert into private.secrets (name, value) values ('pin_key', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (name) do nothing;

alter table public.credentials add column if not exists pin_lookup text unique;

create or replace function public.pin_digest(pin text) returns text language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(pin, (select value from private.secrets where name = 'pin_key'), 'sha256'), 'hex')
$$;

drop function if exists public.set_pin(uuid, text);
-- false = PIN sudah dipakai akun lain (pemanggil harus membuat PIN lain).
create or replace function public.set_pin(uid uuid, pin text) returns boolean language plpgsql security definer set search_path = '' as $$
declare d text;
begin
  if pin !~ '^\d{6}$' then raise exception 'PIN harus 6 angka.'; end if;
  d := public.pin_digest(pin);
  if exists (select 1 from public.credentials where pin_lookup = d and user_id <> uid) then return false; end if;
  insert into public.credentials (user_id, pin_hash, pin_lookup)
  values (uid, extensions.crypt(pin, extensions.gen_salt('bf', 10)), d)
  on conflict (user_id) do update set pin_hash = excluded.pin_hash, pin_lookup = excluded.pin_lookup, updated_at = now();
  return true;
end $$;

create or replace function public.auth_lookup_pin(pin text) returns table (user_id uuid, email text, active boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email::text, p.active and coalesce(e.active, true)
  from public.credentials c
  join auth.users u on u.id = c.user_id
  join public.profiles p on p.id = c.user_id
  left join public.employees e on e.id = p.employee_id
  where c.pin_lookup = public.pin_digest(pin) and c.pin_hash = extensions.crypt(pin, c.pin_hash)
  limit 1
$$;

revoke execute on function public.pin_digest(text), public.set_pin(uuid, text), public.auth_lookup_pin(text) from public, anon, authenticated;
grant execute on function public.pin_digest(text), public.set_pin(uuid, text), public.auth_lookup_pin(text) to service_role;

create index if not exists login_attempts_at on public.login_attempts (at desc) where not ok;
