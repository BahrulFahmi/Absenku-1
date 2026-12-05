-- Kotak keluar WhatsApp: hanya admin (settings.manage) yang boleh mengubah baris.
-- Status kirim ditulis Edge Function wa-send (service role), jadi karyawan tidak perlu UPDATE.
-- Tanpa ini, pembuat pesan bisa mengembalikan status ke "Mengirim" dan mengirim ulang ke nomor lain.
drop policy if exists wa_update on public.wa_outbox;
create policy wa_update on public.wa_outbox for update to authenticated
  using (public.has_perm('settings.manage')) with check (public.has_perm('settings.manage'));

-- Status "terhubung" & petunjuk kunci selalu mengikuti private.wa_secrets,
-- agar cache browser yang lama tidak menimpanya saat pengaturan lain disimpan.
create or replace function private.wa_settings_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  select number_key into k from private.wa_secrets where id = 1;
  new.data := jsonb_set(new.data, '{wa}', coalesce(new.data -> 'wa', '{}'::jsonb)
    || jsonb_build_object('provider', 'watzap', 'connected', k is not null, 'keyHint', coalesce(right(k, 4), '')), true);
  return new;
end $$;
drop trigger if exists settings_wa_sync on public.settings;
create trigger settings_wa_sync before insert or update on public.settings
  for each row execute function private.wa_settings_sync();
