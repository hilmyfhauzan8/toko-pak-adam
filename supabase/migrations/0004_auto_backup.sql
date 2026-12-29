-- =========================================================================
-- TOKO PAK ADAM — 0004: Automated Daily Cloud Backup (Supabase Storage)
-- Runs daily at 00:00 WITA (16:00 UTC) via pg_cron + pg_net -> auto-backup
-- =========================================================================

-- 1. Enable required extensions
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- 2. Private Storage bucket "backups" (Owner-only via RLS; uploads via Edge Function)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('backups', 'backups', false, 20971520, array['application/json'])
on conflict (id) do update
  set public = false,
      file_size_limit = 20971520,
      allowed_mime_types = array['application/json'];

drop policy if exists "backups_owner_select" on storage.objects;
create policy "backups_owner_select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'backups'
    and public.is_store_owner()
  );

drop policy if exists "backups_owner_delete" on storage.objects;
create policy "backups_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'backups'
    and public.is_store_owner()
  );

-- 3. Generate random 256-bit cron trigger token inside Vault (never hardcoded in repo)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'backup_cron_token') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'backup_cron_token',
      'Token internal khusus pemicu cron backup harian ke Supabase Storage'
    );
  end if;
end $$;

-- 4. service_role-only verification helper for the auto-backup Edge Function
create or replace function public.verify_backup_cron_token(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  if p_token is null or length(p_token) < 32 then
    return false;
  end if;

  select decrypted_secret
    into v_secret
    from vault.decrypted_secrets
   where name = 'backup_cron_token'
   limit 1;

  if v_secret is null then
    return false;
  end if;

  return extensions.digest(p_token, 'sha256') = extensions.digest(v_secret, 'sha256');
end;
$$;

revoke all on function public.verify_backup_cron_token(text) from public, anon, authenticated;
grant execute on function public.verify_backup_cron_token(text) to service_role;

-- 5. Schedule daily backup at 00:00 WITA (16:00 UTC)
do $$
begin
  if exists (select 1 from cron.job where jobname = 'daily-backup-wita') then
    perform cron.unschedule('daily-backup-wita');
  end if;
end $$;

select cron.schedule(
  'daily-backup-wita',
  '0 16 * * *',
  $$
  select
    net.http_post(
      url := 'https://kmodllknprzktmkbdqkp.supabase.co/functions/v1/auto-backup',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-backup-token', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'backup_cron_token'
          limit 1
        )
      ),
      body := '{"action":"backup","trigger":"cron"}'::jsonb,
      timeout_milliseconds := 30000
    ) as request_id;
  $$
);
