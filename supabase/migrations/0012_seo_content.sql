-- MELVORA BD (Phase 10): own product titles and descriptions, in English and Bengali, written by the AI router
-- (automation/seo, GitHub Actions "Product content"). Run after 0011_homepage.sql. Safe to run twice.
-- The shop works before and after this: a product without its own content keeps showing the supplier's name and description.

alter table products add column if not exists seo_title text;              -- English title customers and Google see
alter table products add column if not exists seo_meta_description text;  -- English, about 150 characters, for the search result
alter table products add column if not exists seo_description_en text;    -- plain text: paragraphs, optional "- " list lines
alter table products add column if not exists seo_description_bn text;    -- the same in Bengali
alter table products add column if not exists seo_source_hash text;       -- md5 of the supplier name + description the content was written from
alter table products add column if not exists seo_generated_at timestamptz;
alter table products add column if not exists seo_provider text;          -- which AI wrote it (provider/model)
alter table products add column if not exists seo_attempts integer not null default 0;
alter table products add column if not exists seo_failed_hash text;       -- the supplier text the failed attempts were about
alter table products add column if not exists seo_last_error text;

-- The storefront reads this view. `name` is now the AI title when there is one, so every card, cart line and page
-- shows one consistent name without code changes. New columns go at the END (create or replace view only allows that).
create or replace view public_products as
  select id, category_id, product_code,
         coalesce(nullif(btrim(seo_title), ''), name) as name,
         slug, description_html, selling_price,
         compare_at_price, thumbnail_url, in_stock, is_featured, created_at, updated_at, search,
         rating_avg, rating_count, is_flash_deal, is_best_seller,
         case when compare_at_price is not null and selling_price is not null and selling_price > 0 and compare_at_price > selling_price
              then round(((compare_at_price - selling_price) / compare_at_price) * 100)::int
         end as discount_percent,
         seo_meta_description, seo_description_en, seo_description_bn
  from products
  where is_visible and not is_discontinued;

grant select on public_products to anon, authenticated;

-- Work list for the content job: visible products whose supplier text is new or changed since their content was written.
-- A product that failed 3 times on the same supplier text waits until that text changes (or the job is run with --retry-failed).
-- Private: only the service role (the job) can read it.
create or replace view seo_content_queue with (security_invoker = true) as
  select p.id, p.slug, p.name, p.product_code, p.description_html, p.thumbnail_url, p.in_stock, p.created_at,
         p.seo_attempts, p.seo_failed_hash, c.name as category_name,
         md5(p.name || E'\n' || coalesce(p.description_html, '')) as source_hash
  from products p
  left join categories c on c.id = p.category_id
  where p.is_visible and not p.is_discontinued
    and p.seo_source_hash is distinct from md5(p.name || E'\n' || coalesce(p.description_html, ''))
    and (p.seo_attempts < 3 or p.seo_failed_hash is distinct from md5(p.name || E'\n' || coalesce(p.description_html, '')));

revoke all on seo_content_queue from public, anon, authenticated;
grant select on seo_content_queue to service_role;
