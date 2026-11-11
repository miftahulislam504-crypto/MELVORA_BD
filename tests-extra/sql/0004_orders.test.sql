\set ON_ERROR_STOP off
\pset pager off
\pset tuples_only on
create temp table results (name text, ok boolean, detail text);

insert into categories (supplier_category_id, name, slug) values (1,'Men','men');
insert into products (id, supplier_product_id, category_id, name, slug, selling_price, cost_price, in_stock, thumbnail_url)
values
 ('00000000-0000-0000-0000-00000000000a', 1, 1, 'Plain Tee', 'plain-tee', 549, 400, true, 'http://img/a.webp'),
 ('00000000-0000-0000-0000-00000000000b', 2, 1, 'Sneaker', 'sneaker', 1299, 900, true, null),
 ('00000000-0000-0000-0000-00000000000c', 3, 1, 'Sold Out Cap', 'cap', 299, 200, false, null),
 ('00000000-0000-0000-0000-00000000000d', 4, 1, 'Old Belt', 'belt', 199, 100, true, null);
update products set is_discontinued = true where slug = 'belt';
insert into product_images (product_id, url, sort_order) values ('00000000-0000-0000-0000-00000000000b','http://img/b1.webp',0);
insert into product_variants (id, product_id, option_name, option_value, in_stock, supplier_variant_id) overriding system value values
 (101,'00000000-0000-0000-0000-00000000000b','Size','42',true,1),
 (102,'00000000-0000-0000-0000-00000000000b','Size','43',false,2),
 (103,'00000000-0000-0000-0000-00000000000b','Colour','Black',true,3),
 (104,'00000000-0000-0000-0000-00000000000b','Colour','White',true,4),
 (105,'00000000-0000-0000-0000-00000000000a',null,null,true,5);  -- unnamed variant must be ignored

create or replace function try_order(p jsonb) returns text language plpgsql as $$
begin
  return (create_order(p))::text;
exception when others then return 'ERR ' || sqlerrm;
end $$;

create or replace function base(items jsonb, key text default null, phone text default '01711111111', extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('idempotency_key', key, 'customer_name','Rahim','customer_phone',phone,
    'shipping_address', jsonb_build_object('district','Dhaka','area','Mirpur','address_line','House 1'),
    'shipping_fee', 60, 'items', items) || extra
$$;

\echo '--- 1 success (tee x2 + sneaker 42/black x1)'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000a","variant_ids":[],"quantity":2},{"product_id":"00000000-0000-0000-0000-00000000000b","variant_ids":[101,103],"quantity":1}]', 'key-1'));
\echo '--- 2 same key returns same order (duplicate true)'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000a","variant_ids":[],"quantity":1}]', 'key-1'));
\echo '--- order rows'
select order_no, subtotal, shipping_fee, total, status, payment_method, payment_status from orders;
select name_snapshot, variant_label, variant_id, variant_ids, quantity, unit_price, unit_cost, thumbnail_url from order_items order by id;
select status, note from order_events;
\echo '--- 3 out of stock'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000c","variant_ids":[],"quantity":1}]'));
\echo '--- 4 discontinued'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000d","variant_ids":[],"quantity":1}]'));
\echo '--- 5 variant required (no options)'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000b","variant_ids":[],"quantity":1}]'));
\echo '--- 6 only one of two groups'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000b","variant_ids":[101],"quantity":1}]'));
\echo '--- 7 two from same group'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000b","variant_ids":[103,104],"quantity":1}]'));
\echo '--- 8 out of stock variant'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000b","variant_ids":[102,103],"quantity":1}]'));
\echo '--- 9 variant of another product'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000a","variant_ids":[101],"quantity":1}]'));
\echo '--- 10 unnamed variant id is rejected'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000a","variant_ids":[105],"quantity":1}]'));
\echo '--- 11 price changed (expected 1000, real 609)'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000a","variant_ids":[],"quantity":1}]', null, '01722222222', '{"expected_total":1000}'));
\echo '--- 12 expected total matches (549+60=609)'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000a","variant_ids":[],"quantity":1}]', 'key-2', '01733333333', '{"expected_total":609}'));
\echo '--- 13 bad quantity / empty / too many lines'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000a","variant_ids":[],"quantity":11}]'));
select try_order(base('[]'));
select try_order(base((select jsonb_agg(jsonb_build_object('product_id','00000000-0000-0000-0000-00000000000a','variant_ids','[]'::jsonb,'quantity',1)) from generate_series(1,21))));
\echo '--- 14 client cannot set its own price'
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000a","variant_ids":[],"quantity":1,"price":1}]', 'key-3', '01744444444'));
select unit_price from order_items where order_id = (select id from orders where idempotency_key='key-3');
\echo '--- 15 rate limit: 5 per hour per phone (phone 01711111111 has 1 so far)'
select substr(try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000a","variant_ids":[],"quantity":1}]', 'rl-'||g)),1,60) from generate_series(1,5) g;
\echo '--- 16 status change writes a timeline event'
update orders set status = 'confirmed' where order_no = (select order_no from orders order by created_at limit 1);
select o.order_no, e.status, e.note from order_events e join orders o on o.id = e.order_id order by e.id limit 3;
\echo '--- 17 anon / authenticated cannot call create_order'
set role anon;
select try_order(base('[{"product_id":"00000000-0000-0000-0000-00000000000a","variant_ids":[],"quantity":1}]'));
select create_order('{}'::jsonb);
reset role;
set role authenticated;
select create_order('{}'::jsonb);
reset role;
\echo '--- 18 anon cannot read orders'
set role anon;
select count(*) from orders;
reset role;
