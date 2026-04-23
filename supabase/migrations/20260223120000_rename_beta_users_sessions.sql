-- Rename auth tables: beta_users -> users, beta_sessions -> sessions.
-- Safe to run once on existing databases that still use the old names.
-- Fresh installs should use supabase/schema.sql (already uses users/sessions).

do $mig$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'beta_sessions'
  ) and not exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'sessions'
  ) then
    alter table public.beta_sessions rename to sessions;
  end if;

  if exists (
    select 1 from pg_indexes
    where schemaname = 'public' and indexname = 'beta_sessions_user_id_idx'
  ) then
    alter index public.beta_sessions_user_id_idx rename to sessions_user_id_idx;
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'beta_users'
  ) and not exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'users'
  ) then
    alter table public.beta_users rename to users;
  end if;
end
$mig$;
