-- MELVORA BD: look-alike product groups (DropbazarBD lists one item many times: one listing per design, colour or model).
-- Run after 0014_dropbazar_orders.sql, BEFORE the next DropbazarBD sync. Safe to run twice.
--
-- Nothing is merged: every listing stays its own product, so orders, supplier ids and the supplier order sheet work as before.
-- Products that look alike (near-identical name, same price, same category) share a group_key. The shop shows ONE card per group
-- (the "head") and, on the product page, lets the customer pick the other designs of the group.

alter table products add column if not exists group_key text;                              -- shared by the products of one group; null = not grouped
alter table products add column if not exists is_group_head boolean not null default true; -- the one product of the group the shop lists
alter table products add column if not exists group_size integer not null default 1;       -- how many products the group holds (1 = not grouped)

create index if not exists products_group_key_idx on products (group_key) where group_key is not null;

-- Which product of each group the shop lists: one that can be bought (visible, not discontinued), in stock first, then the oldest.
-- Called by the supplier sync, by the stock rule job and by the admin Hide/Show buttons, so the head is always a product that is on sale.
-- group_size counts only the products that are on sale. Only changed rows are written. Returns how many rows changed.
create or replace function refresh_group_heads() returns integer
language plpgsql security definer set search_path = public as $$
declare
  changed integer := 0;
  step integer;
begin
  with ranked as (
    select id,
           row_number() over (
             partition by group_key
             order by (is_visible and not is_discontinued) desc, in_stock desc, created_at asc, id asc
           ) as rn,
           count(*) filter (where is_visible and not is_discontinued) over (partition by group_key) as on_sale
    from products
    where group_key is not null
  )
  update products p
     set is_group_head = (r.rn = 1),
         group_size = greatest(r.on_sale, 1)::int
    from ranked r
   where p.id = r.id
     and (p.is_group_head is distinct from (r.rn = 1) or p.group_size is distinct from greatest(r.on_sale, 1)::int);
  get diagnostics step = row_count;
  changed := changed + step;

  -- A product that left its group (its group_key was cleared) is a normal product again.
  update products set is_group_head = true, group_size = 1
   where group_key is null and (is_group_head is not true or group_size <> 1);
  get diagnostics step = row_count;
  changed := changed + step;

  return changed;
end $$;

revoke all on function refresh_group_heads() from public, anon, authenticated;
grant execute on function refresh_group_heads() to service_role;

-- The storefront view: the same as 0012, with three new columns at the END (create or replace view only allows that).
create or replace view public_products as
  select id, category_id, product_code,
         coalesce(nullif(btrim(seo_title), ''), name) as name,
         slug, description_html, selling_price,
         compare_at_price, thumbnail_url, in_stock, is_featured, created_at, updated_at, search,
         rating_avg, rating_count, is_flash_deal, is_best_seller,
         case when compare_at_price is not null and selling_price is not null and selling_price > 0 and compare_at_price > selling_price
              then round(((compare_at_price - selling_price) / compare_at_price) * 100)::int
         end as discount_percent,
         seo_meta_description, seo_description_en, seo_description_bn,
         group_key, is_group_head, group_size
  from products
  where is_visible and not is_discontinued;

grant select on public_products to anon, authenticated;

-- Category counts count cards, not look-alikes, so "24 products" matches what the category page lists.
create or replace view public_category_counts as
  select category_id, count(*)::int as product_count
  from public_products
  where category_id is not null and is_group_head
  group by category_id;

grant select on public_category_counts to anon, authenticated;

-- Set the groups for products that are already in the shop, if any group keys exist (a no-op on a fresh install).
select refresh_group_heads();
