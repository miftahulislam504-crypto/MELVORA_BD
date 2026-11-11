-- MIx Shop BD: initial schema (Phase 0)
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Later phases add their own migration files (reviews, returns, etc.).

create extension if not exists pg_trgm;

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- Enums
create type order_status as enum ('pending','confirmed','sent_to_supplier','shipped','delivered','cancelled','returned');
create type payment_method as enum ('cod','bkash','nagad','card');
create type payment_status as enum ('unpaid','pending_verification','paid','refunded');
create type social_platform as enum ('facebook','instagram','telegram');
create type post_status as enum ('queued','posted','failed','skipped');

-- Catalog (filled by the supplier sync, Phase 1)
create table categories (
  id bigint generated always as identity primary key,
  supplier_category_id integer unique,
  parent_id bigint references categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  image_url text,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table products (
  id uuid primary key default gen_random_uuid(),
  supplier_product_id integer not null unique,
  category_id bigint references categories(id) on delete set null,
  product_code text,
  name text not null,
  slug text not null unique,
  description_html text,                 -- sanitized before saving
  supplier_price numeric(12,2),          -- supplier "price"
  supplier_discount numeric(12,2),       -- supplier "discount"
  cost_price numeric(12,2),              -- supplier "sale_price": what we pay (private)
  suggested_price numeric(12,2),         -- supplier "reselling_price"
  selling_price numeric(12,2),           -- final price from pricing_rules
  compare_at_price numeric(12,2),        -- struck-through price shown to customers
  thumbnail_url text,                    -- our own mirrored copy
  supplier_status integer,
  in_stock boolean not null default true,
  is_visible boolean not null default true,
  is_featured boolean not null default false,
  content_hash text,                     -- used to skip unchanged products during sync
  raw jsonb,                             -- last supplier payload (private)
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(product_code, ''))
  ) stored
);
create index products_category_idx on products (category_id);
create index products_listing_idx on products (is_visible, in_stock, created_at desc);
create index products_search_idx on products using gin (search);
create index products_name_trgm_idx on products using gin (name gin_trgm_ops);

create table product_images (
  id bigint generated always as identity primary key,
  product_id uuid not null references products(id) on delete cascade,
  url text not null,                     -- our mirrored copy
  source_url text,                       -- original supplier path
  sort_order integer not null default 0,
  unique (product_id, source_url)
);
create index product_images_product_idx on product_images (product_id, sort_order);

create table product_variants (
  id bigint generated always as identity primary key,
  product_id uuid not null references products(id) on delete cascade,
  supplier_variant_id integer,
  supplier_attribute_id integer,
  option_name text,                      -- e.g. Size, Colour
  option_value text,                     -- e.g. XL, Black
  in_stock boolean not null default true,
  unique (product_id, supplier_variant_id)
);

create table pricing_rules (
  id bigint generated always as identity primary key,
  category_id bigint references categories(id) on delete cascade,  -- null = global rule
  markup_percent numeric(6,2) not null default 0,
  min_margin_amount numeric(12,2) not null default 0,
  rounding_step integer not null default 10,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Customers and orders
create table customers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text,
  phone text,
  email text,
  created_at timestamptz not null default now()
);

create table addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  label text,
  recipient_name text not null,
  phone text not null,
  division text,
  district text,
  area text,
  address_line text not null,
  is_default boolean not null default false
);

create table coupons (
  code text primary key,
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value numeric(12,2) not null,
  min_subtotal numeric(12,2) not null default 0,
  max_uses integer,
  used_count integer not null default 0,
  expires_at timestamptz,
  is_active boolean not null default true
);

create sequence order_no_seq start 1001;

create table orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique default ('MSB-' || nextval('order_no_seq')::text),
  customer_id uuid references customers(id) on delete set null,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  shipping_address jsonb not null,
  status order_status not null default 'pending',
  payment_method payment_method not null default 'cod',
  payment_status payment_status not null default 'unpaid',
  payment_reference text,                -- bKash/Nagad TrxID
  subtotal numeric(12,2) not null,
  shipping_fee numeric(12,2) not null default 0,
  discount_total numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  coupon_code text references coupons(code) on delete set null,
  supplier_order_ref text,
  tracking_code text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_phone_idx on orders (customer_phone);
create index orders_status_idx on orders (status, created_at desc);

create table order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  variant_id bigint references product_variants(id) on delete set null,
  name_snapshot text not null,
  variant_label text,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null,
  unit_cost numeric(12,2)
);

create table order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders(id) on delete cascade,
  status order_status not null,
  note text,
  created_at timestamptz not null default now()
);

-- Automation (Phases 1, 5, 6, 7)
create table sync_runs (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('full','stock')),
  status text not null default 'running' check (status in ('running','success','partial','failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  pages_fetched integer not null default 0,
  products_seen integer not null default 0,
  products_changed integer not null default 0,
  products_unchanged integer not null default 0,
  products_hidden integer not null default 0,
  error text
);

create table social_posts (
  id bigint generated always as identity primary key,
  product_id uuid references products(id) on delete set null,
  platform social_platform not null,
  status post_status not null default 'queued',
  caption text,
  hashtags text[],
  image_url text,
  link_url text,
  external_post_id text,
  attempts integer not null default 0,
  error text,
  scheduled_at timestamptz,
  posted_at timestamptz,
  created_at timestamptz not null default now()
);
create index social_posts_product_idx on social_posts (product_id, platform, created_at desc);

create table conversations (
  id bigint generated always as identity primary key,
  platform social_platform not null,
  external_user_id text not null,
  display_name text,
  handoff_to_human boolean not null default false,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  unique (platform, external_user_id)
);

create table messages (
  id bigint generated always as identity primary key,
  conversation_id bigint not null references conversations(id) on delete cascade,
  direction text not null check (direction in ('in','out')),
  kind text not null default 'message' check (kind in ('message','comment')),
  external_id text unique,
  body text not null,
  ai_provider text,
  created_at timestamptz not null default now()
);

create table ai_runs (
  id bigint generated always as identity primary key,
  task text not null,
  provider text not null,
  model text,
  success boolean not null,
  latency_ms integer,
  error text,
  created_at timestamptz not null default now()
);

-- updated_at triggers
create trigger categories_updated_at before update on categories for each row execute function set_updated_at();
create trigger products_updated_at before update on products for each row execute function set_updated_at();
create trigger orders_updated_at before update on orders for each row execute function set_updated_at();

-- Security: RLS on every table. Only categories have a public read policy.
-- products holds private data (cost_price, raw), so the storefront reads it through the views below.
-- Everything else is reachable only with the service role key (server side).
alter table categories enable row level security;
alter table products enable row level security;
alter table product_images enable row level security;
alter table product_variants enable row level security;
alter table pricing_rules enable row level security;
alter table customers enable row level security;
alter table addresses enable row level security;
alter table coupons enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table order_events enable row level security;
alter table sync_runs enable row level security;
alter table social_posts enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table ai_runs enable row level security;

create policy "Public can read visible categories" on categories for select using (is_visible);

-- Public views: safe columns only (no cost, supplier ids or raw payloads).
create view public_products as
  select id, category_id, product_code, name, slug, description_html, selling_price,
         compare_at_price, thumbnail_url, in_stock, is_featured, created_at, updated_at, search
  from products
  where is_visible;

create view public_product_images as
  select i.id, i.product_id, i.url, i.sort_order
  from product_images i join products p on p.id = i.product_id
  where p.is_visible;

create view public_product_variants as
  select v.id, v.product_id, v.option_name, v.option_value, v.in_stock
  from product_variants v join products p on p.id = v.product_id
  where p.is_visible;

grant select on public_products, public_product_images, public_product_variants to anon, authenticated;
