-- MIx Shop BD: Phase 1 additions (supplier sync). Run after 0001_init.sql.

-- Sync run details (counts, unmapped categories/variants, detected response fields)
alter table sync_runs add column if not exists stats jsonb;

-- Sync-owned flag: product vanished from the supplier feed or has an inactive status.
-- (is_visible stays admin-owned and is never changed by the sync.)
alter table products add column if not exists is_discontinued boolean not null default false;

-- products.last_synced_at = last time this row's data changed from the supplier (unchanged rows are not rewritten)

alter table product_images add column if not exists is_mirrored boolean not null default false;
alter table product_images add column if not exists thumb_url text;
create index if not exists product_images_pending_idx on product_images (id) where not is_mirrored;

-- Public bucket for our own optimized copies of supplier images (Supabase free plan: 1 GB)
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

-- Recreate the public views: hide discontinued products, expose thumb_url, hide variants without a name
drop view if exists public_products;
drop view if exists public_product_images;
drop view if exists public_product_variants;

create view public_products as
  select id, category_id, product_code, name, slug, description_html, selling_price,
         compare_at_price, thumbnail_url, in_stock, is_featured, created_at, updated_at, search
  from products
  where is_visible and not is_discontinued;

create view public_product_images as
  select i.id, i.product_id, i.url, i.thumb_url, i.sort_order
  from product_images i join products p on p.id = i.product_id
  where p.is_visible and not p.is_discontinued;

create view public_product_variants as
  select v.id, v.product_id, v.option_name, v.option_value, v.in_stock
  from product_variants v join products p on p.id = v.product_id
  where p.is_visible and not p.is_discontinued and v.option_value is not null;

grant select on public_products, public_product_images, public_product_variants to anon, authenticated;

-- Optional starting price rule (global): 35% markup, at least 60 BDT profit, round up to the next 10 BDT.
-- Uncomment to use; without any rule the supplier's suggested reselling price is used.
-- insert into pricing_rules (category_id, markup_percent, min_margin_amount, rounding_step) values (null, 35, 60, 10);

-- Images that keep failing are retried only a few times so they never block the queue
alter table product_images add column if not exists mirror_attempts integer not null default 0;
