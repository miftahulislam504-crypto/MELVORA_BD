-- MELVORA BD: homepage content managed from the admin panel (Admin > Homepage). Run after 0010_security.sql.
-- Safe to run twice. Run it BEFORE deploying the new homepage code: until then the shop still works,
-- it just shows the built-in default homepage text and no slider, ratings, flash deals or best sellers.

-- 1. Product flags and rating, edited in Admin > Products.
--    Rating is only shown on a product card when an admin has filled in BOTH the average and the number of ratings.
alter table products add column if not exists rating_avg numeric(2,1) check (rating_avg is null or (rating_avg >= 0 and rating_avg <= 5));
alter table products add column if not exists rating_count integer check (rating_count is null or rating_count >= 0);
alter table products add column if not exists is_flash_deal boolean not null default false;
alter table products add column if not exists is_best_seller boolean not null default false;

create index if not exists products_flash_idx on products (created_at desc) where is_flash_deal and is_visible and not is_discontinued;
create index if not exists products_best_idx on products (created_at desc) where is_best_seller and is_visible and not is_discontinued;

-- 2. public_products gets the new columns at the END (create or replace view only allows that) and a ready-made discount percent.
create or replace view public_products as
  select id, category_id, product_code, name, slug, description_html, selling_price,
         compare_at_price, thumbnail_url, in_stock, is_featured, created_at, updated_at, search,
         rating_avg, rating_count, is_flash_deal, is_best_seller,
         case when compare_at_price is not null and selling_price is not null and selling_price > 0 and compare_at_price > selling_price
              then round(((compare_at_price - selling_price) / compare_at_price) * 100)::int
         end as discount_percent
  from products
  where is_visible and not is_discontinued;

grant select on public_products to anon, authenticated;

create index if not exists products_discount_idx on products (created_at desc)
  where is_visible and not is_discontinued and compare_at_price is not null;

-- 3. Best sellers: units sold per product in the last 90 days (cancelled and returned orders left out).
--    Only the product id and a count are exposed, nothing about customers or orders.
create or replace view public_best_sellers as
  select i.product_id, sum(i.quantity)::int as units_sold
  from order_items i
  join orders o on o.id = i.order_id
  join products p on p.id = i.product_id
  where i.product_id is not null
    and o.status not in ('cancelled', 'returned')
    and o.created_at >= now() - interval '90 days'
    and p.is_visible and not p.is_discontinued
  group by i.product_id;

grant select on public_best_sellers to anon, authenticated;

-- 4. Slider banners. The storefront may read only the banners that are switched on and inside their dates.
create table if not exists home_banners (
  id bigint generated always as identity primary key,
  badge text,                              -- small pill above the headline, e.g. "Premium Shopping Experience"
  title text not null,                     -- headline
  highlight text,                          -- the part of the headline shown in the accent colour, e.g. "door."
  subtitle text,
  image_url text,                          -- picture on the right (a PNG or WebP with a clear background looks best)
  cta_label text,
  cta_href text,
  cta2_label text,
  cta2_href text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists home_banners_order_idx on home_banners (sort_order, id);
drop trigger if exists home_banners_updated_at on home_banners;
create trigger home_banners_updated_at before update on home_banners for each row execute function set_updated_at();

alter table home_banners enable row level security;
drop policy if exists "Public can read live banners" on home_banners;
create policy "Public can read live banners" on home_banners for select to anon, authenticated
  using (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
grant select on home_banners to anon, authenticated;

-- 5. Homepage text (announcement bar, shopping benefits, special offer, flash deal timer, "why choose us") is one row in
--    app_settings under the key 'home'. That one row is readable by the storefront; every other setting stays private.
insert into app_settings (key, value) values ('home', '{}') on conflict (key) do nothing;
drop policy if exists "Public can read homepage content" on app_settings;
create policy "Public can read homepage content" on app_settings for select to anon, authenticated using (key = 'home');
grant select on app_settings to anon, authenticated;

-- 6. Public bucket for the pictures uploaded in Admin > Homepage.
insert into storage.buckets (id, name, public)
values ('site-media', 'site-media', true)
on conflict (id) do nothing;
