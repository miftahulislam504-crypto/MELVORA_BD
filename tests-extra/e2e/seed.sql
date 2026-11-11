-- Fixtures for e2e.mjs (run.sh applies this before every run; it clears orders and products first).
-- A Plain Tee 549 | B Sneaker 1299 (needs Size + Colour) | C out of stock | D discontinued
delete from order_events; delete from order_items; delete from orders; delete from addresses; delete from customers;
delete from rate_limits;
-- The two sign-in users that proxy.mjs pretends Supabase Auth knows (token-alice, token-bob).
insert into auth.users (id, email) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'alice@example.com'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'bob@example.com')
on conflict (id) do nothing;
delete from product_images; delete from product_variants; delete from products; delete from categories;
alter sequence order_no_seq restart with 1001;
insert into categories (supplier_category_id, name, slug) values (1, 'Men', 'men');
insert into products (id, supplier_product_id, category_id, name, slug, selling_price, cost_price, in_stock, thumbnail_url, description_html) values
 ('00000000-0000-4000-8000-00000000000a', 1, (select id from categories where slug = 'men'), 'Plain Tee', 'plain-tee', 549, 400, true, 'https://img.example/a.webp', '<p>A soft plain cotton tee in four colours.</p>'),
 ('00000000-0000-4000-8000-00000000000b', 2, (select id from categories where slug = 'men'), 'Sneaker', 'sneaker', 1299, 900, true, null, '<p>Light everyday sneaker.</p>'),
 ('00000000-0000-4000-8000-00000000000c', 3, (select id from categories where slug = 'men'), 'Sold Out Cap', 'sold-out-cap', 299, 200, false, null, null),
 ('00000000-0000-4000-8000-00000000000d', 4, (select id from categories where slug = 'men'), 'Old Belt', 'old-belt', 199, 100, true, null, null);
update products set is_discontinued = true where slug = 'old-belt';
insert into product_images (product_id, url, sort_order) values ('00000000-0000-4000-8000-00000000000b', 'https://img.example/b1.webp', 0);
insert into product_variants (id, product_id, option_name, option_value, in_stock, supplier_variant_id) overriding system value values
 (101, '00000000-0000-4000-8000-00000000000b', 'Size', '42', true, 1),
 (102, '00000000-0000-4000-8000-00000000000b', 'Size', '43', false, 2),
 (103, '00000000-0000-4000-8000-00000000000b', 'Colour', 'Black', true, 3),
 (104, '00000000-0000-4000-8000-00000000000b', 'Colour', 'White', true, 4);
