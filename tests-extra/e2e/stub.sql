-- Stand-ins for what Supabase provides, so migrations 0001-0004 run on a plain PostgreSQL 16.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create schema storage; create table storage.buckets (id text primary key, name text, public boolean);
grant usage on schema public to anon, authenticated, service_role;
-- Supabase gives its API roles access to every table created later; row level security is what stops anon/authenticated.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
