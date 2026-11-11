-- Scenarios for migration 0005 (run on a database with 0001-0005 applied). Every check raises an error when it fails.
\set ON_ERROR_STOP on
\pset tuples_only on
begin;
truncate orders, order_items, order_events, order_alerts, customers, addresses, product_variants, product_images, products, categories restart identity cascade;
alter sequence order_no_seq restart with 1001;
update app_settings set value = '{"auto_hide_days": 3, "pending_hours": 12, "confirmed_hours": 24, "supplier_hours": 72, "shipped_hours": 168}' where key = 'ops';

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

insert into categories (supplier_category_id, name, slug) values (1, 'Men', 'men');
insert into products (id, supplier_product_id, category_id, name, slug, selling_price, cost_price, in_stock) values
  ('00000000-0000-4000-8000-00000000000a', 1, 1, 'Plain Tee', 'plain-tee', 549, 400, true),
  ('00000000-0000-4000-8000-00000000000b', 2, 1, 'Sneaker', 'sneaker', 1299, 900, true),
  ('00000000-0000-4000-8000-00000000000c', 3, 1, 'Cap', 'cap', 299, 200, false);
insert into product_variants (id, product_id, option_name, option_value, in_stock, supplier_variant_id) overriding system value values
  (101, '00000000-0000-4000-8000-00000000000b', 'Size', '42', true, 1), (102, '00000000-0000-4000-8000-00000000000b', 'Size', '43', true, 2);

-- ---------- out_of_stock_since trigger
select pg_temp.eq('inserted out-of-stock product has a start time', (select out_of_stock_since is not null from products where slug = 'cap'), true);
select pg_temp.eq('in-stock product has none', (select out_of_stock_since is null from products where slug = 'plain-tee'), true);
update products set in_stock = false where slug = 'plain-tee';
select pg_temp.eq('going out of stock sets the time', (select out_of_stock_since is not null from products where slug = 'plain-tee'), true);
update products set out_of_stock_since = now() - interval '10 days' where slug = 'plain-tee';
update products set in_stock = false where slug = 'plain-tee';   -- an unchanged value must not reset the clock
select pg_temp.eq('an unchanged in_stock keeps the original time', (select out_of_stock_since < now() - interval '9 days' from products where slug = 'plain-tee'), true);
update products set in_stock = true where slug = 'plain-tee';
select pg_temp.eq('back in stock clears the time', (select out_of_stock_since is null from products where slug = 'plain-tee'), true);

-- ---------- apply_stock_visibility
select pg_temp.eq('3 days: a product out of stock for a moment stays visible', (select (apply_stock_visibility()->>'hidden')::int from (select 1) x), 0);
update products set out_of_stock_since = now() - interval '4 days' where slug = 'cap';
select pg_temp.eq('3 days: out of stock for 4 days is hidden', (apply_stock_visibility()->>'hidden')::int, 1);
select pg_temp.eq('hidden with the auto reason', (select hidden_reason from products where slug = 'cap'), 'auto_out_of_stock');
select pg_temp.eq('hidden product leaves the public view', (select count(*) from public_products where slug = 'cap'), 0::bigint);
select pg_temp.eq('running again hides nothing new', (apply_stock_visibility()->>'hidden')::int, 0);
update products set in_stock = true where slug = 'cap';
select pg_temp.eq('back in stock: shown again', (apply_stock_visibility()->>'shown')::int, 1);
select pg_temp.eq('visible and no reason', (select is_visible and hidden_reason is null from products where slug = 'cap'), true);
update products set is_visible = false where slug = 'cap';   -- hidden by hand (Table Editor): hidden_reason stays null
select pg_temp.eq('a product hidden by hand is never shown by the rule', (apply_stock_visibility()->>'shown')::int, 0);
select pg_temp.eq('still hidden', (select is_visible from products where slug = 'cap'), false);
update products set is_visible = true where slug = 'cap';
update app_settings set value = jsonb_set(value, '{auto_hide_days}', '0') where key = 'ops';
update products set in_stock = false where slug = 'cap';
select pg_temp.eq('0 days: hidden at once', (apply_stock_visibility()->>'hidden')::int, 1);
update app_settings set value = jsonb_set(value, '{auto_hide_days}', 'null') where key = 'ops';
update products set is_visible = true, hidden_reason = null, in_stock = false where slug = 'cap';
select pg_temp.eq('null: the rule is off', (apply_stock_visibility()->>'hidden')::int, 0);
update app_settings set value = jsonb_set(value, '{auto_hide_days}', '3') where key = 'ops';
update products set in_stock = true where slug = 'cap';

-- ---------- orders for the next checks (made by the real create_order)
select create_order('{"idempotency_key":"k-1","customer_name":"Rahim","customer_phone":"01711111111","shipping_address":{"district":"Dhaka","area":"Mirpur","address_line":"House 1"},"shipping_fee":60,
  "items":[{"product_id":"00000000-0000-4000-8000-00000000000a","variant_ids":[],"quantity":2},{"product_id":"00000000-0000-4000-8000-00000000000b","variant_ids":[101],"quantity":1}]}') is not null as made;
select create_order('{"idempotency_key":"k-2","customer_name":"Karim","customer_phone":"01722222222","shipping_address":{"district":"Sylhet","area":"Zindabazar","address_line":"Flat 2"},"shipping_fee":120,
  "items":[{"product_id":"00000000-0000-4000-8000-00000000000a","variant_ids":[],"quantity":1}]}') is not null as made;

-- ---------- admin_update_order: allowed and refused moves
select pg_temp.fails_with('unknown order', $$select admin_update_order('{"order_no":"MSB-9999","status":"confirmed"}')$$, 'ADMIN_ERROR:not_found');
select pg_temp.fails_with('bad status name', $$select admin_update_order('{"order_no":"MSB-1001","status":"flying"}')$$, 'ADMIN_ERROR:invalid_status');
select pg_temp.fails_with('pending cannot jump to shipped', $$select admin_update_order('{"order_no":"MSB-1001","status":"shipped"}')$$, 'ADMIN_ERROR:bad_transition:pending>shipped');
select pg_temp.fails_with('a refused request changes nothing (note)', $$select admin_update_order('{"order_no":"MSB-1001","status":"delivered","admin_note":"x"}')$$, 'bad_transition');
select pg_temp.eq('no admin note was saved by the refused request', (select admin_note is null from orders where order_no = 'MSB-1001'), true);
select pg_temp.eq('confirm with a note for the customer', admin_update_order('{"order_no":"MSB-1001","status":"confirmed","event_note":"We called you"}')->>'status', 'confirmed');
select pg_temp.eq('event kept the note', (select note from order_events where order_id = (select id from orders where order_no='MSB-1001') and status = 'confirmed'), 'We called you');
select pg_temp.eq('send to supplier with ref + cost', admin_update_order('{"order_no":"MSB-1001","status":"sent_to_supplier","supplier_order_ref":"  SUP-77 ","fulfillment_cost":70}')->>'status', 'sent_to_supplier');
select pg_temp.eq('ref trimmed', (select supplier_order_ref from orders where order_no = 'MSB-1001'), 'SUP-77');
select pg_temp.eq('event without a note has none (not the previous note)', (select note is null from order_events where order_id = (select id from orders where order_no='MSB-1001') and status = 'sent_to_supplier'), true);
select pg_temp.eq('shipped with tracking', admin_update_order('{"order_no":"MSB-1001","status":"shipped","tracking_code":"PTH123"}')->>'status', 'shipped');
select pg_temp.eq('same status again makes no event', (admin_update_order('{"order_no":"MSB-1001","status":"shipped","event_note":"dup"}')->>'status'), 'shipped');
select pg_temp.eq('event count', (select count(*) from order_events where order_id = (select id from orders where order_no='MSB-1001')), 4::bigint);
select pg_temp.eq('COD unpaid before delivery', (select payment_status::text from orders where order_no = 'MSB-1001'), 'unpaid');
select pg_temp.eq('delivered', admin_update_order('{"order_no":"MSB-1001","status":"delivered"}')->>'status', 'delivered');
select pg_temp.eq('COD becomes paid on delivery', (select payment_status::text from orders where order_no = 'MSB-1001'), 'paid');
select pg_temp.fails_with('delivered cannot be cancelled', $$select admin_update_order('{"order_no":"MSB-1001","status":"cancelled"}')$$, 'bad_transition');
select pg_temp.eq('delivered can be returned', admin_update_order('{"order_no":"MSB-1001","status":"returned","payment_status":"refunded"}')->>'status', 'returned');
select pg_temp.eq('explicit payment status wins', (select payment_status::text from orders where order_no = 'MSB-1001'), 'refunded');
select pg_temp.fails_with('returned is final', $$select admin_update_order('{"order_no":"MSB-1001","status":"pending"}')$$, 'bad_transition');
select pg_temp.eq('order 2: fields without a status make no event', (admin_update_order('{"order_no":"MSB-1002","admin_note":"VIP","fulfillment_cost":90}')->>'status'), 'pending');
select pg_temp.eq('only the placed event', (select count(*) from order_events where order_id = (select id from orders where order_no='MSB-1002')), 1::bigint);
select pg_temp.eq('cost cleared with null', (admin_update_order('{"order_no":"MSB-1002","fulfillment_cost":null}')->>'order_no'), 'MSB-1002');
select pg_temp.eq('cost is null', (select fulfillment_cost is null from orders where order_no = 'MSB-1002'), true);
select pg_temp.fails_with('negative cost', $$select admin_update_order('{"order_no":"MSB-1002","fulfillment_cost":-5}')$$, 'ADMIN_ERROR:invalid_cost');
select pg_temp.fails_with('bad payment status', $$select admin_update_order('{"order_no":"MSB-1002","payment_status":"maybe"}')$$, 'ADMIN_ERROR:invalid_payment');
select pg_temp.fails_with('tracking too long', format($f$select admin_update_order('{"order_no":"MSB-1002","tracking_code":"%s"}')$f$, repeat('x', 81)), 'ADMIN_ERROR:too_long:tracking_code');
select pg_temp.eq('cancel pending', admin_update_order('{"order_no":"MSB-1002","status":"cancelled"}')->>'status', 'cancelled');
-- the full allowed table, checked exhaustively
do $$
declare f order_status; t order_status; ok boolean; expected boolean; n int := 0; r text;
begin
  for f in select unnest(enum_range(null::order_status)) loop
    for t in select unnest(enum_range(null::order_status)) loop
      if f = t then continue; end if;
      expected := (f, t) in (('pending','confirmed'),('pending','cancelled'),('confirmed','sent_to_supplier'),('confirmed','cancelled'),('sent_to_supplier','shipped'),('sent_to_supplier','cancelled'),('shipped','delivered'),('shipped','returned'),('delivered','returned'));
      insert into orders (customer_name, customer_phone, shipping_address, subtotal, total, status) values ('T', '01700000000', '{}', 1, 1, f) returning order_no into r;
      begin
        perform admin_update_order(jsonb_build_object('order_no', r, 'status', t::text));
        ok := true;
      exception when others then ok := false; end;
      if ok is distinct from expected then raise exception 'FAIL transition % -> %: allowed=% expected=%', f, t, ok, expected; end if;
      n := n + 1;
    end loop;
  end loop;
  insert into t_pass select 1 from generate_series(1, n);
end $$;

delete from orders where customer_name = 'T';   -- the orders made by the loop above
-- ---------- admin_stats (orders 1001 returned, 1002 cancelled; add a delivered one and an open one with known numbers)
insert into orders (customer_name, customer_phone, shipping_address, subtotal, shipping_fee, total, status, fulfillment_cost)
  values ('D', '01733333333', '{}', 1000, 60, 1060, 'delivered', 50) returning id \gset d_
insert into order_items (order_id, name_snapshot, quantity, unit_price, unit_cost) values (:'d_id', 'X', 2, 500, 300);
insert into orders (customer_name, customer_phone, shipping_address, subtotal, shipping_fee, total, status)
  values ('E', '01744444444', '{}', 400, 120, 520, 'shipped') returning id \gset e_
insert into order_items (order_id, name_snapshot, quantity, unit_price, unit_cost) values (:'e_id', 'Y', 1, 400, null);
create temp table s as select admin_stats(now() - interval '1 hour', now() + interval '1 hour') as j;
select pg_temp.eq('realized orders', (select (j#>>'{buckets,realized,orders}')::int from s), 1);
select pg_temp.eq('realized revenue', (select (j#>>'{buckets,realized,revenue}')::numeric from s), 1060::numeric);
select pg_temp.eq('realized margin (500-300)*2', (select (j#>>'{buckets,realized,margin}')::numeric from s), 400::numeric);
select pg_temp.eq('realized profit 400+60-50', (select (j#>>'{buckets,realized,profit}')::numeric from s), 410::numeric);
select pg_temp.eq('expected: unknown cost counts as zero margin', (select (j#>>'{buckets,expected,margin}')::numeric from s), 0::numeric);
select pg_temp.eq('expected: flagged as missing cost', (select (j#>>'{buckets,expected,missing_cost_orders}')::int from s), 1);
select pg_temp.eq('lost orders (returned + cancelled)', (select (j#>>'{buckets,lost,orders}')::int from s), 2);
select pg_temp.eq('placed (1001, 1002, delivered, shipped)', (select (j->>'placed')::int from s), 4);
select pg_temp.eq('open now counts', (select (j#>>'{open_now,shipped}')::int from s), 1);
select pg_temp.eq('a range with no orders is empty, not an error', admin_stats(now() + interval '1 day', now() + interval '2 days')->>'placed', '0');
select pg_temp.eq('no limits works', (admin_stats(null, null)->>'placed')::int > 0, true);

-- ---------- delayed + unavailable + alerts
delete from orders where status in ('cancelled', 'returned', 'delivered');
delete from order_alerts;
insert into orders (customer_name, customer_phone, shipping_address, subtotal, total, status, created_at) values ('Old', '01755555555', '{}', 100, 100, 'pending', now() - interval '13 hours');
insert into orders (customer_name, customer_phone, shipping_address, subtotal, total, status, created_at) values ('Fresh', '01766666666', '{}', 100, 100, 'pending', now() - interval '2 hours');
select pg_temp.eq('13h pending is delayed (limit 12), 2h pending is not', (select jsonb_array_length(admin_delayed_orders())), 1);
select pg_temp.eq('shipped: measured from when it was shipped, not from creation', (select jsonb_array_length(admin_delayed_orders()) from (select 1) x), 1);
insert into order_events (order_id, status, created_at) select id, 'shipped', now() - interval '9 days' from orders where status = 'shipped';   -- as if it was shipped 9 days ago
select pg_temp.eq('9 days shipped is delayed (limit 7 days)', (select jsonb_array_length(admin_delayed_orders())), 2);
select pg_temp.eq('first delayed is the one waiting longest', (admin_delayed_orders()->0->>'status'), 'shipped');
select pg_temp.eq('only_new before marking', jsonb_array_length(admin_delayed_orders(true)), 2);
select pg_temp.eq('marking returns the count', mark_order_alerts((select jsonb_agg(jsonb_build_object('order_id', x->>'order_id', 'kind', 'delayed', 'status', x->>'status')) from jsonb_array_elements(admin_delayed_orders(true)) x)), 2);
select pg_temp.eq('only_new after marking is empty', jsonb_array_length(admin_delayed_orders(true)), 0);
select pg_temp.eq('marking again adds nothing', mark_order_alerts((select jsonb_agg(jsonb_build_object('order_id', x->>'order_id', 'kind', 'delayed', 'status', x->>'status')) from jsonb_array_elements(admin_delayed_orders()) x)), 0);
select pg_temp.eq('still listed for the dashboard', jsonb_array_length(admin_delayed_orders()), 2);
update app_settings set value = jsonb_set(value, '{pending_hours}', '1') where key = 'ops';
select pg_temp.eq('settings change the limit (1h: both pending are delayed)', jsonb_array_length(admin_delayed_orders()), 3);
update app_settings set value = jsonb_set(value, '{pending_hours}', '12') where key = 'ops';

insert into orders (customer_name, customer_phone, shipping_address, subtotal, total, status) values ('U', '01777777777', '{}', 549, 549, 'confirmed') returning id \gset u_
insert into order_items (order_id, product_id, name_snapshot, quantity, unit_price) values (:'u_id', '00000000-0000-4000-8000-00000000000a', 'Plain Tee', 1, 549);
select pg_temp.eq('in-stock product: not unavailable', jsonb_array_length(admin_unavailable_orders()), 0);
update products set in_stock = false where slug = 'plain-tee';
select pg_temp.eq('out of stock: flagged', jsonb_array_length(admin_unavailable_orders()), 1);
update products set in_stock = true where slug = 'plain-tee';
update order_items set variant_ids = '{102}', product_id = '00000000-0000-4000-8000-00000000000b' where order_id = :'u_id';
update product_variants set in_stock = false where id = 102;
select pg_temp.eq('chosen option out of stock: flagged', jsonb_array_length(admin_unavailable_orders()), 1);
update product_variants set in_stock = true where id = 102;
update order_items set product_id = null where order_id = :'u_id';
select pg_temp.eq('deleted product: flagged', jsonb_array_length(admin_unavailable_orders()), 1);
update orders set status = 'sent_to_supplier' where id = :'u_id';
select pg_temp.eq('once sent to the supplier it is no longer flagged', jsonb_array_length(admin_unavailable_orders()), 0);

-- ---------- permissions (as on Supabase: API roles can reach every table, row level security must be what stops them)
commit;
begin;
grant all on all tables in schema public to anon, authenticated, service_role;
insert into auth.users (id, email) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin@example.com') on conflict do nothing;
insert into admin_users (user_id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') on conflict do nothing;
select pg_temp.eq('the service role sees the admin user', (select count(*) from admin_users), 1::bigint);
select pg_temp.eq('there are alerts and settings to hide', (select count(*) from order_alerts) > 0 and (select count(*) from app_settings) > 0, true);
set local role anon;
select pg_temp.fails_with('anon cannot call admin_update_order', $$select admin_update_order('{}')$$, 'permission denied');
select pg_temp.fails_with('anon cannot call admin_stats', $$select admin_stats(null, null)$$, 'permission denied');
select pg_temp.fails_with('anon cannot call apply_stock_visibility', $$select apply_stock_visibility()$$, 'permission denied');
select pg_temp.fails_with('anon cannot call mark_order_alerts', $$select mark_order_alerts('[]')$$, 'permission denied');
select pg_temp.eq('anon sees no admin users', (select count(*) from admin_users), 0::bigint);
select pg_temp.eq('anon sees no settings', (select count(*) from app_settings), 0::bigint);
select pg_temp.eq('anon sees no alerts', (select count(*) from order_alerts), 0::bigint);
reset role;
set local role authenticated;
select pg_temp.fails_with('a signed-in customer cannot call admin_update_order', $$select admin_update_order('{}')$$, 'permission denied');
select pg_temp.eq('a signed-in customer sees no admin users', (select count(*) from admin_users), 0::bigint);
reset role;
select 'ALL CHECKS PASSED: ' || count(*) from t_pass;
rollback;
