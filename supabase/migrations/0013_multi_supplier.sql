-- MELVORA BD: multi-supplier, Phase 0 (foundation). Run after 0012_seo_content.sql. Safe to run twice.
-- Customers see no change. Mohasagor keeps working as before; Dropbazar is added in the next phases.
-- IMPORTANT: run this BEFORE the new sync code runs (the sync now writes supplier_id).

-- 1. Suppliers. auto_order = place orders through the supplier's API by itself (off until you switch it on, later phase).
create table if not exists suppliers (
  id bigint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  is_active boolean not null default true,
  auto_order boolean not null default false,
  created_at timestamptz not null default now()
);
alter table suppliers enable row level security;

insert into suppliers (slug, name) values
  ('mohasagor', 'Mohasagor'),
  ('dropbazar', 'DropbazarBD')
on conflict (slug) do nothing;

-- 2. Products: every product belongs to one supplier. Supplier product ids are only unique per supplier
--    (Mohasagor product 42 and Dropbazar product 42 are different products).
alter table products add column if not exists supplier_id bigint references suppliers(id);
update products set supplier_id = (select id from suppliers where slug = 'mohasagor') where supplier_id is null;
alter table products alter column supplier_id set not null;
alter table products drop constraint if exists products_supplier_product_id_key;
create unique index if not exists products_supplier_product_uidx on products (supplier_id, supplier_product_id);

-- 3. Categories: the same idea. Categories you made by hand (no supplier_category_id) need no supplier.
alter table categories add column if not exists supplier_id bigint references suppliers(id);
update categories set supplier_id = (select id from suppliers where slug = 'mohasagor')
  where supplier_id is null and supplier_category_id is not null;
alter table categories drop constraint if exists categories_supplier_category_id_key;
create unique index if not exists categories_supplier_category_uidx on categories (supplier_id, supplier_category_id);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'categories_supplier_pair_check') then
    alter table categories add constraint categories_supplier_pair_check
      check (supplier_category_id is null or supplier_id is not null);
  end if;
end $$;

-- 4. Sync log: which supplier a run was for.
alter table sync_runs add column if not exists supplier_id bigint references suppliers(id);
update sync_runs set supplier_id = (select id from suppliers where slug = 'mohasagor') where supplier_id is null;

-- 5. Order lines remember their supplier (kept even if the product is deleted later).
--    Before this migration Mohasagor was the only supplier, so every existing line belongs to it.
alter table order_items add column if not exists supplier_id bigint references suppliers(id);
update order_items oi set supplier_id = p.supplier_id from products p where p.id = oi.product_id and oi.supplier_id is null;
update order_items set supplier_id = (select id from suppliers where slug = 'mohasagor') where supplier_id is null;

-- 6. One row per supplier per order: this is what is placed with the supplier, and what the supplier reports back.
--    An order with items from two suppliers gets two rows. Status here is the supplier's side only; orders.status stays yours.
create table if not exists supplier_orders (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders(id) on delete cascade,
  supplier_id bigint not null references suppliers(id),
  status text not null default 'pending'
    constraint supplier_orders_status_check
    check (status in ('pending', 'placed', 'processing', 'shipped', 'delivered', 'returned', 'cancelled', 'refunded', 'failed')),
  supplier_order_id text,                -- the supplier's own id (what its API takes for status / cancel)
  supplier_order_ref text,               -- the order number a person reads in the supplier's panel
  tracking_code text,
  courier text,
  product_cost numeric(12,2) check (product_cost is null or product_cost >= 0),
  delivery_cost numeric(12,2) check (delivery_cost is null or delivery_cost >= 0),
  cod_amount numeric(12,2),
  attempts integer not null default 0,
  last_error text,
  placed_at timestamptz,
  last_event_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, supplier_id)
);
create index if not exists supplier_orders_status_idx on supplier_orders (supplier_id, status);
alter table supplier_orders enable row level security;   -- no policy: only the server (service role) reads or writes it

drop trigger if exists supplier_orders_updated_at on supplier_orders;
create trigger supplier_orders_updated_at before update on supplier_orders for each row execute function set_updated_at();

-- 7. New order lines: fill in the supplier from the product, and make sure the order has a supplier_orders row for it.
--    create_order needs no change.
create or replace function order_item_supplier() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.supplier_id is null and new.product_id is not null then
    select supplier_id into new.supplier_id from products where id = new.product_id;
  end if;
  if new.supplier_id is not null then
    insert into supplier_orders (order_id, supplier_id) values (new.order_id, new.supplier_id)
    on conflict (order_id, supplier_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function order_item_supplier() from public, anon, authenticated;

drop trigger if exists order_items_supplier on order_items;
create trigger order_items_supplier before insert on order_items for each row execute function order_item_supplier();

-- 8. Existing orders get their supplier_orders row too, carrying over what was typed in by hand
--    (orders.supplier_order_ref and orders.tracking_code stay as they are; the admin screens still use them for now).
insert into supplier_orders (order_id, supplier_id, status, supplier_order_ref, tracking_code)
select o.id, l.supplier_id,
       case o.status
         when 'sent_to_supplier' then 'placed'
         when 'shipped' then 'shipped'
         when 'delivered' then 'delivered'
         when 'returned' then 'returned'
         when 'cancelled' then 'cancelled'
         else 'pending'
       end,
       o.supplier_order_ref, o.tracking_code
from orders o
join (select distinct order_id, supplier_id from order_items where supplier_id is not null) l on l.order_id = o.id
on conflict (order_id, supplier_id) do nothing;
