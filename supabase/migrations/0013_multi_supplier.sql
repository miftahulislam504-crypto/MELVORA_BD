-- MELVORA BD: Phase 11 (more than one supplier). Run after 0012_seo_content.sql.
-- Safe to run twice. Existing products, categories and sync logs become supplier 1 (Mohasagor); nothing visible changes.

-- 1. The suppliers (server only: RLS on, no policy, so the public key cannot read it)
create table if not exists suppliers (
  id smallint primary key,
  code text not null unique,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table suppliers enable row level security;

insert into suppliers (id, code, name) values
  (1, 'mohasagor', 'Mohasagor'),
  (2, 'dropbazar', 'DropbazarBD')
on conflict (id) do nothing;

-- 2. Every product, category and sync run belongs to a supplier
alter table products   add column if not exists supplier_id smallint not null default 1 references suppliers(id);
alter table categories add column if not exists supplier_id smallint not null default 1 references suppliers(id);
alter table sync_runs  add column if not exists supplier_id smallint references suppliers(id);
update sync_runs set supplier_id = 1 where supplier_id is null;

-- 3. Supplier ids are only unique inside one supplier, so drop the old single-column unique rules
--    (found by what they cover, not by name) and add (supplier, id) ones.
do $$
declare c record;
begin
  for c in
    select con.conname, t.relname
    from pg_constraint con
    join pg_class t on t.oid = con.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public' and con.contype = 'u'
      and (
        (t.relname = 'products'   and (select array_agg(a.attname::text) from unnest(con.conkey) k join pg_attribute a on a.attrelid = t.oid and a.attnum = k) = array['supplier_product_id'])
        or
        (t.relname = 'categories' and (select array_agg(a.attname::text) from unnest(con.conkey) k join pg_attribute a on a.attrelid = t.oid and a.attnum = k) = array['supplier_category_id'])
      )
  loop
    execute format('alter table %I drop constraint %I', c.relname, c.conname);
  end loop;
end $$;

create unique index if not exists products_supplier_product_uidx   on products   (supplier_id, supplier_product_id);
create unique index if not exists categories_supplier_category_uidx on categories (supplier_id, supplier_category_id);
create index if not exists sync_runs_supplier_idx on sync_runs (supplier_id, id desc);
