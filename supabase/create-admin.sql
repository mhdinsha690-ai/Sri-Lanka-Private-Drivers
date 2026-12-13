-- Create (or reset) an Admin login from the Supabase SQL Editor.
-- Use this when `npm run create-admin` can't be run, or when an admin forgot the password.
--
-- 1. Change the three values below if you like.
-- 2. Supabase → SQL Editor → New query → paste this whole file → Run.
-- 3. Log in with the username and password. You will be asked to choose a new password.
--
-- Safe to run more than once: an existing login gets the new password, is switched on,
-- given the Admin role, and its failed-login lock is cleared.

do $$
declare
  v_username  text := 'inshaf';      -- lowercase letters, numbers, dot or underscore
  v_full_name text := 'Inshaf';
  v_password  text := 'Inshaf@123';  -- temporary, at least 8 characters

  v_email text;
  v_id    uuid;
  v_role  uuid;
begin
  v_username := lower(trim(v_username));
  if v_username !~ '^[a-z0-9._]{3,32}$' then
    raise exception 'Username: 3-32 characters, lowercase letters, numbers, dot or underscore.';
  end if;
  if length(v_password) < 8 then
    raise exception 'The password needs at least 8 characters.';
  end if;

  select id into v_role from public.roles where key = 'admin';
  if v_role is null then
    raise exception 'No admin role found. Run supabase/schema.sql first.';
  end if;

  -- Must match WORKER_EMAIL_DOMAIN in the app (default below).
  v_email := v_username || '@workers.euroasia.internal';

  select id into v_id from auth.users where email = v_email;

  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
      extensions.crypt(v_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('username', v_username, 'full_name', v_full_name),
      now(), now(), '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), v_id, v_id::text,
      jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
      'email', now(), now(), now()
    );
  else
    update auth.users
    set encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf')),
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        banned_until       = null,
        updated_at         = now()
    where id = v_id;
  end if;

  insert into public.workers (id, username, full_name, role_id, is_active, must_change_password)
  values (v_id, v_username, v_full_name, v_role, true, true)
  on conflict (id) do update
    set role_id = excluded.role_id, is_active = true, must_change_password = true, updated_at = now();

  delete from public.login_attempts where username = v_username;

  raise notice 'Admin ready. Username: %  (temporary password as set above)', v_username;
end $$;

-- Check: should show one row with role "admin" and is_active = true.
select w.username, w.full_name, r.key as role, w.is_active, w.must_change_password
from public.workers w join public.roles r on r.id = w.role_id
order by w.created_at;
