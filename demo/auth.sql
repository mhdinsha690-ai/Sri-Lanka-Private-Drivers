-- DEMO ONLY. Stands in for Supabase's built-in "auth" schema on a plain local Postgres,
-- so the app can run on this computer without a Supabase project. Never run on Supabase.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator login noinherit password 'demo-authenticator';
  end if;
end $$;
grant anon, authenticated, service_role to authenticator;

create schema auth;
create table auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text unique not null,
  encrypted_password text,
  raw_user_meta_data jsonb not null default '{}',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Helpers the demo sign-in server calls (service role only).
create schema demo_auth;
grant usage on schema demo_auth to service_role;

create function demo_auth._json(u auth.users) returns jsonb language sql immutable as $$
  select jsonb_build_object('id', u.id, 'email', u.email, 'hash', u.encrypted_password,
    'meta', u.raw_user_meta_data, 'created_at', u.created_at, 'updated_at', u.updated_at)
$$;

create function demo_auth.find_user(p_email text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select demo_auth._json(u) from auth.users u where lower(u.email) = lower(p_email)
$$;

create function demo_auth.get_user(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select demo_auth._json(u) from auth.users u where u.id = p_id
$$;

create function demo_auth.create_user(p_email text, p_hash text, p_meta jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  insert into auth.users (email, encrypted_password, raw_user_meta_data)
  values (lower(p_email), p_hash, coalesce(p_meta, '{}'))
  returning demo_auth._json(users)
$$;

create function demo_auth.update_user(p_id uuid, p_email text, p_hash text, p_meta jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  update auth.users set
    email = coalesce(lower(p_email), email),
    encrypted_password = coalesce(p_hash, encrypted_password),
    raw_user_meta_data = case when p_meta is null then raw_user_meta_data else raw_user_meta_data || p_meta end,
    updated_at = now()
  where id = p_id
  returning demo_auth._json(users)
$$;

create function demo_auth.delete_user(p_id uuid) returns jsonb
language sql security definer set search_path = '' as $$
  delete from auth.users where id = p_id returning demo_auth._json(users)
$$;

revoke execute on all functions in schema demo_auth from public;
grant execute on all functions in schema demo_auth to service_role;
