-- Scenarios for migration 0009 (run on a database with 0001-0009 applied). Every check raises an error when it fails.
\set ON_ERROR_STOP on
\pset tuples_only on
begin;
truncate rate_limits, ai_runs, sync_runs, social_posts, orders, order_items, order_events, order_alerts, customers, addresses,
  product_variants, product_images, products, categories restart identity cascade;
alter sequence order_no_seq restart with 1001;

create temp table t_pass (n int);
grant all on t_pass to public;   -- the permission checks below run as anon / authenticated
create or replace function pg_temp.eq(name text, actual anyelement, expected anyelement) returns void language plpgsql as $$
begin
  if actual is distinct from expected then raise exception 'FAIL %: got %, expected %', name, actual, expected; end if;
  insert into t_pass values (1);
end $$;
create or replace function pg_temp.fails_with(name text, sql text, code text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm like '%' || code || '%' then insert into t_pass values (1); return; end if;
    raise exception 'FAIL %: wrong error %, expected %', name, sqlerrm, code;
  end;
  raise exception 'FAIL %: no error, expected %', name, code;
end $$;

\echo --- 1 counting: three allowed, the fourth refused, with a wait time
select pg_temp.eq('hit 1 allowed', (rate_limit_hit('t:a', 3, 60)->>'allowed')::boolean, true);
select pg_temp.eq('hit 2 allowed', (rate_limit_hit('t:a', 3, 60)->>'allowed')::boolean, true);
select pg_temp.eq('hit 3 allowed', (rate_limit_hit('t:a', 3, 60)->>'allowed')::boolean, true);
select pg_temp.eq('allowed hit has no wait', (rate_limit_hit('t:ok', 3, 60)->>'retry_after')::int, 0);
select pg_temp.eq('hit 4 refused', (rate_limit_hit('t:a', 3, 60)->>'allowed')::boolean, false);
select pg_temp.eq('refused hit is counted', (select hits from rate_limits where key = 't:a'), 4);
select pg_temp.eq('wait is the rest of the window', (rate_limit_hit('t:a', 3, 60)->>'retry_after')::int, 60);
select pg_temp.eq('hits reported', (rate_limit_hit('t:a', 3, 60)->>'hits')::int, 6);

\echo --- 2 keys are independent
select pg_temp.eq('another key starts fresh', (rate_limit_hit('t:b', 3, 60)->>'allowed')::boolean, true);
select pg_temp.eq('another key has its own count', (select hits from rate_limits where key = 't:b'), 1);

\echo --- 3 the window: refused hits do not extend it, and it resets once it has passed
update rate_limits set window_start = now() - interval '30 seconds' where key = 't:a';
select pg_temp.eq('wait shrinks as the window ages', (rate_limit_hit('t:a', 3, 60)->>'retry_after')::int, 30);
select pg_temp.eq('window start is not moved by a refused hit', (select window_start from rate_limits where key = 't:a'), now() - interval '30 seconds');
update rate_limits set window_start = now() - interval '61 seconds' where key = 't:a';
select pg_temp.eq('allowed again after the window', (rate_limit_hit('t:a', 3, 60)->>'allowed')::boolean, true);
select pg_temp.eq('count restarts at 1', (select hits from rate_limits where key = 't:a'), 1);
select pg_temp.eq('window restarts now', (select window_start from rate_limits where key = 't:a'), now());
select pg_temp.eq('a limit of 1 refuses the second hit', (rate_limit_hit('t:one', 1, 10)->>'allowed')::boolean, true);
select pg_temp.eq('a limit of 1 refuses the second hit (2)', (rate_limit_hit('t:one', 1, 10)->>'allowed')::boolean, false);

\echo --- 4 bad input is refused
select pg_temp.fails_with('null key', $$select rate_limit_hit(null, 3, 60)$$, 'bad key');
select pg_temp.fails_with('empty key', $$select rate_limit_hit('', 3, 60)$$, 'bad key');
select pg_temp.fails_with('key over 200 characters', $$select rate_limit_hit(repeat('x', 201), 3, 60)$$, 'bad key');
select pg_temp.fails_with('limit 0', $$select rate_limit_hit('t:x', 0, 60)$$, 'bad limit');
select pg_temp.fails_with('window 0', $$select rate_limit_hit('t:x', 3, 0)$$, 'bad limit');
select pg_temp.fails_with('window over a day', $$select rate_limit_hit('t:x', 3, 86401)$$, 'bad limit');
select pg_temp.eq('a 200 character key is fine', (rate_limit_hit(repeat('x', 200), 3, 60)->>'allowed')::boolean, true);

\echo --- 5 maintenance_prune deletes only what is old and finished
insert into ai_runs (task, provider, model, success, latency_ms, created_at) values
  ('caption', 'gemini', 'm', true, 10, now() - interval '31 days'),
  ('caption', 'gemini', 'm', true, 10, now() - interval '29 days');
insert into sync_runs (kind, status, started_at, finished_at) values
  ('full', 'success', now() - interval '92 days', now() - interval '91 days'),
  ('full', 'success', now() - interval '10 days', now() - interval '10 days'),
  ('full', 'running', now() - interval '100 days', null);
insert into categories (supplier_category_id, name, slug) values (1, 'Men', 'men');
insert into products (id, supplier_product_id, category_id, name, slug, selling_price, in_stock) values
  ('00000000-0000-4000-8000-00000000000a', 1, 1, 'Plain Tee', 'plain-tee', 549, true);
insert into social_posts (product_id, platform, status, created_at) values
  ('00000000-0000-4000-8000-00000000000a', 'telegram', 'posted', now() - interval '91 days'),
  ('00000000-0000-4000-8000-00000000000a', 'facebook', 'failed', now() - interval '91 days'),
  ('00000000-0000-4000-8000-00000000000a', 'instagram', 'skipped', now() - interval '91 days'),
  ('00000000-0000-4000-8000-00000000000a', 'telegram', 'queued', now() - interval '120 days'),
  ('00000000-0000-4000-8000-00000000000a', 'telegram', 'posted', now() - interval '5 days');
update rate_limits set window_start = now() - interval '2 days' where key = 't:b';
create temp table t_prune as select maintenance_prune() as r;
select pg_temp.eq('old ai_runs removed', (select (r->>'ai_runs')::int from t_prune), 1);
select pg_temp.eq('recent ai_runs kept', (select count(*) from ai_runs), 1::bigint);
select pg_temp.eq('old finished sync_runs removed', (select (r->>'sync_runs')::int from t_prune), 1);
select pg_temp.eq('recent and unfinished sync_runs kept', (select count(*) from sync_runs), 2::bigint);
select pg_temp.eq('old finished social_posts removed', (select (r->>'social_posts')::int from t_prune), 3);
select pg_temp.eq('queued and recent social_posts kept', (select count(*) from social_posts), 2::bigint);
select pg_temp.eq('queued post kept even when very old', (select count(*) from social_posts where status = 'queued'), 1::bigint);
select pg_temp.eq('expired rate limit rows removed', (select (r->>'rate_limits')::int from t_prune), 1);
select pg_temp.eq('fresh rate limit rows kept', (select count(*) from rate_limits where key = 't:a'), 1::bigint);
select pg_temp.eq('running prune twice is harmless', (maintenance_prune()->>'ai_runs')::int, 0);

\echo --- 6 uptime state exists and starts empty
select pg_temp.eq('uptime row', (select value->>'down_since' is null from app_settings where key = 'uptime'), true);

\echo --- 7 trigger functions can no longer be called by hand, but still fire
grant all on all tables in schema public to anon, authenticated, service_role;
set local role anon;
select pg_temp.fails_with('anon cannot call set_updated_at', $$select set_updated_at()$$, 'permission denied');
select pg_temp.fails_with('anon cannot call log_order_status', $$select log_order_status()$$, 'permission denied');
select pg_temp.fails_with('anon cannot call track_out_of_stock', $$select track_out_of_stock()$$, 'permission denied');
reset role;
update products set in_stock = false where id = '00000000-0000-4000-8000-00000000000a';
select pg_temp.eq('the out-of-stock trigger still fires', (select out_of_stock_since is not null from products where id = '00000000-0000-4000-8000-00000000000a'), true);

\echo --- 8 the new functions and table are server only
set local role anon;
select pg_temp.fails_with('anon cannot call rate_limit_hit', $$select rate_limit_hit('t:z', 3, 60)$$, 'permission denied');
select pg_temp.fails_with('anon cannot call maintenance_prune', $$select maintenance_prune()$$, 'permission denied');
select pg_temp.eq('anon sees no rate limit rows', (select count(*) from rate_limits), 0::bigint);
reset role;
set local role authenticated;
select pg_temp.fails_with('a signed-in customer cannot call rate_limit_hit', $$select rate_limit_hit('t:z', 3, 60)$$, 'permission denied');
select pg_temp.fails_with('a signed-in customer cannot call maintenance_prune', $$select maintenance_prune()$$, 'permission denied');
select pg_temp.eq('a signed-in customer sees no rate limit rows', (select count(*) from rate_limits), 0::bigint);
reset role;
set local role service_role;
select pg_temp.eq('the server can call rate_limit_hit', (rate_limit_hit('t:srv', 3, 60)->>'allowed')::boolean, true);
select pg_temp.eq('the server can call maintenance_prune', (maintenance_prune()->>'ai_runs')::int, 0);
reset role;

select 'ALL CHECKS PASSED: ' || count(*) from t_pass;
rollback;
