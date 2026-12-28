-- Only for the isolated local PostgreSQL cluster created by start.mjs.
create role authenticated;
create role service_role;
create role anon;
create role test_api login noinherit;
grant authenticated to test_api;
create schema auth;
create schema storage;
create schema extensions;
create table auth.users (
  id uuid primary key, email text, email_confirmed_at timestamptz, invited_at timestamptz,
  banned_until timestamptz, raw_user_meta_data jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),
    nullif(current_setting('request.headers',true),'')::jsonb->>'x-local-actor')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select jsonb_build_object('sub',auth.uid())
$$;
grant usage on schema auth to authenticated;
create table storage.objects(bucket_id text,name text,owner_id text,metadata jsonb);
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table auth.local_migrations (name text primary key);
