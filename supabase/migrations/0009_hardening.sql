-- MIx Shop BD: Phase 8 additions (security hardening, maintenance, uptime state). Run after 0008_bot.sql.
-- Safe to run twice.

-- 1. Rate limits shared by every Worker instance (a Worker has no memory that lasts between requests, so the count lives here).
--    One row per key ("<scope>:<hashed address or order number>"). Fixed window: the first hit starts the window,
--    the count resets when the window has passed. Server only: RLS on and no policy.
create table if not exists rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0 check (hits >= 0)
);
create index if not exists rate_limits_window_idx on rate_limits (window_start);
alter table rate_limits enable row level security;

-- Counts one hit and says whether it is allowed. Returns {"allowed": bool, "hits": n, "retry_after": seconds}.
create or replace function rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_hits integer;
  v_start timestamptz;
  v_retry integer;
begin
  if p_key is null or length(p_key) = 0 or length(p_key) > 200 then raise exception 'rate_limit_hit: bad key'; end if;
  if p_limit is null or p_limit < 1 or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'rate_limit_hit: bad limit or window';
  end if;

  insert into rate_limits as r (key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    window_start = case when r.window_start + make_interval(secs => p_window_seconds) <= now() then now() else r.window_start end,
    hits = case when r.window_start + make_interval(secs => p_window_seconds) <= now() then 1 else r.hits + 1 end
  returning r.hits, r.window_start into v_hits, v_start;

  v_retry := greatest(1, ceil(extract(epoch from (v_start + make_interval(secs => p_window_seconds) - now())))::integer);
  return jsonb_build_object('allowed', v_hits <= p_limit, 'hits', v_hits, 'retry_after', case when v_hits <= p_limit then 0 else v_retry end);
end $$;

-- 2. Clean-up of tables that only grow. Returns how many rows each step deleted.
--    ai_runs: 30 days. sync_runs: finished runs older than 90 days. rate_limits: windows are at most a day long.
--    social_posts: finished posts (posted, failed, skipped) older than 90 days; queued posts are never touched.
--    (The pictures of those posts live in Storage: the scheduled job removes them before calling this.)
create or replace function maintenance_prune() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_rate integer; v_ai integer; v_sync integer; v_social integer;
begin
  delete from rate_limits where window_start < now() - interval '1 day';
  get diagnostics v_rate = row_count;
  delete from ai_runs where created_at < now() - interval '30 days';
  get diagnostics v_ai = row_count;
  delete from sync_runs where finished_at is not null and finished_at < now() - interval '90 days';
  get diagnostics v_sync = row_count;
  delete from social_posts where status in ('posted', 'failed', 'skipped') and created_at < now() - interval '90 days';
  get diagnostics v_social = row_count;
  return jsonb_build_object('rate_limits', v_rate, 'ai_runs', v_ai, 'sync_runs', v_sync, 'social_posts', v_social);
end $$;

-- 3. Uptime monitor memory (automation/uptime): since when the site has been down and when it last alerted.
insert into app_settings (key, value) values ('uptime', '{"down_since": null, "last_alert_at": null}')
on conflict (key) do nothing;

-- 4. Only the server may call these.
revoke all on function rate_limit_hit(text, integer, integer) from public, anon, authenticated;
revoke all on function maintenance_prune() from public, anon, authenticated;
grant execute on function rate_limit_hit(text, integer, integer) to service_role;
grant execute on function maintenance_prune() to service_role;

-- 5. Trigger functions are not meant to be called by hand. Supabase's API exposes every function in the public schema,
--    so take the call permission away from the public roles (triggers keep working: firing a trigger does not need it).
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
