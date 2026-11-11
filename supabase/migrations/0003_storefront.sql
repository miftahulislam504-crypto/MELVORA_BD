-- MIx Shop BD: Phase 2 additions (storefront). Run after 0002_sync.sql.

-- Product counts per category, so the storefront can hide categories that have no visible products.
-- Built on public_products, so hidden and discontinued products are never counted.
create or replace view public_category_counts as
  select category_id, count(*)::int as product_count
  from public_products
  where category_id is not null
  group by category_id;

grant select on public_category_counts to anon, authenticated;

-- Indexes for the shop page (price sorting, featured products on the home page).
create index if not exists products_price_idx on products (selling_price) where is_visible and not is_discontinued;
create index if not exists products_featured_idx on products (created_at desc) where is_featured and is_visible and not is_discontinued;
