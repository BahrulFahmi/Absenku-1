-- Pilihan penyedia WhatsApp: Watzap.id (API key + number key) atau Fonnte (satu token perangkat).
-- Kunci tetap di private.wa_secrets; untuk Fonnte number_key kosong.

drop function if exists public.wa_secret_set(text, text);
create or replace function public.wa_secret_set(provider text, api_key text, number_key text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare hint text;
begin
  if not public.has_perm('settings.manage') then raise exception 'Akses ditolak: hanya Super Admin yang dapat mengatur WhatsApp.'; end if;
  provider := lower(trim(coalesce(provider, '')));
  api_key := trim(coalesce(api_key, '')); number_key := trim(coalesce(number_key, ''));
  if provider not in ('watzap', 'fonnte') then raise exception 'Penyedia WhatsApp tidak dikenal.'; end if;
  if length(api_key) < 8 or api_key ~ '\s' then
    raise exception '% tidak valid.', case provider when 'fonnte' then 'Token Fonnte' else 'API key Watzap' end;
  end if;
  if provider = 'watzap' and (length(number_key) < 8 or number_key ~ '\s') then raise exception 'Number key Watzap tidak valid.'; end if;
  if provider = 'fonnte' then number_key := ''; end if;
  insert into private.wa_secrets (id, provider, api_key, number_key, updated_at, updated_by)
  values (1, provider, api_key, number_key, now(), auth.uid())
  on conflict (id) do update set provider = excluded.provider, api_key = excluded.api_key, number_key = excluded.number_key,
    updated_at = now(), updated_by = auth.uid();
  update public.settings set data = data where id = 1; -- trigger wa_settings_sync mengisi status
  hint := right(case provider when 'fonnte' then api_key else number_key end, 4);
  insert into public.audit (id, action, object, summary)
  values ('aud-' || replace(gen_random_uuid()::text, '-', ''), 'Hubungkan WhatsApp',
    case provider when 'fonnte' then 'Fonnte' else 'Watzap' end, 'Kunci ••••' || hint);
end $$;
revoke execute on function public.wa_secret_set(text, text, text) from public, anon;
grant execute on function public.wa_secret_set(text, text, text) to authenticated;

create or replace function public.wa_secret_clear() returns void
language plpgsql security definer set search_path = '' as $$
declare p text;
begin
  if not public.has_perm('settings.manage') then raise exception 'Akses ditolak: hanya Super Admin yang dapat mengatur WhatsApp.'; end if;
  select provider into p from private.wa_secrets where id = 1;
  delete from private.wa_secrets where id = 1;
  update public.settings set data = data where id = 1;
  insert into public.audit (id, action, object, summary)
  values ('aud-' || replace(gen_random_uuid()::text, '-', ''), 'Putuskan WhatsApp',
    case p when 'fonnte' then 'Fonnte' else 'Watzap' end, '-');
end $$;

-- Status di settings.wa selalu mengikuti kunci tersimpan.
create or replace function private.wa_settings_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  select provider, api_key, number_key into s from private.wa_secrets where id = 1;
  new.data := jsonb_set(new.data, '{wa}', coalesce(new.data -> 'wa', '{}'::jsonb) || jsonb_build_object(
    'provider', coalesce(s.provider, ''),
    'connected', s.provider is not null,
    'keyHint', coalesce(right(case s.provider when 'fonnte' then s.api_key else s.number_key end, 4), '')), true);
  return new;
end $$;
