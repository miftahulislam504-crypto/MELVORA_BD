-- MIx Shop BD: Phase 4 additions (admin panel, supplier orders, stock auto-hide, alerts, profit). Run after 0004_orders.sql.
-- Safe to run twice.

-- 1. Who may use the admin panel. The app can read this table but never write it: you add yourself with SQL (see README).
create table if not exists admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table admin_users enable row level security;

-- 2. Operating settings, one row. Edited from Admin > Settings.
create table if not exists app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table app_settings enable row level security;
insert into app_settings (key, value) values
  ('ops', '{"auto_hide_days": 3, "pending_hours": 12, "confirmed_hours": 24, "supplier_hours": 72, "shipped_hours": 168}')
on conflict (key) do nothing;

-- 3. Orders: an internal note (never shown to the customer) and what fulfilling the order really cost you
--    (supplier delivery or any other cost), so the profit figures are honest.
alter table orders add column if not exists admin_note text;
alter table orders add column if not exists fulfillment_cost numeric(12,2) check (fulfillment_cost is null or fulfillment_cost >= 0);

-- 4. Products: since when a product has been out of stock, and why it is hidden.
--    The supplier sync sets in_stock; this trigger notes the moment it changed, so the sync code needs no change.
alter table products add column if not exists out_of_stock_since timestamptz;
alter table products add column if not exists hidden_reason text check (hidden_reason in ('manual', 'auto_out_of_stock'));
update products set out_of_stock_since = now() where not in_stock and out_of_stock_since is null;

create or replace function track_out_of_stock() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if not new.in_stock then new.out_of_stock_since := coalesce(new.out_of_stock_since, now()); end if;
  elsif old.in_stock and not new.in_stock then
    new.out_of_stock_since := now();
  elsif not old.in_stock and new.in_stock then
    new.out_of_stock_since := null;
  elsif not new.in_stock and new.out_of_stock_since is null then
    new.out_of_stock_since := now();
  end if;
  return new;
end $$;

drop trigger if exists products_out_of_stock on products;
create trigger products_out_of_stock before insert or update of in_stock on products
  for each row execute function track_out_of_stock();

-- 5. Which order alerts were already sent, so each problem is reported once.
create table if not exists order_alerts (
  order_id uuid not null references orders(id) on delete cascade,
  kind text not null check (kind in ('delayed', 'unavailable')),
  status order_status not null,
  alerted_at timestamptz not null default now(),
  primary key (order_id, kind, status)
);
alter table order_alerts enable row level security;

create index if not exists order_events_order_status_idx on order_events (order_id, status, created_at desc);

-- 6. The status trigger from 0004 now also keeps the optional note the admin typed (shown to the customer on /track).
create or replace function log_order_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into order_events (order_id, status, note)
    values (new.id, new.status, nullif(btrim(coalesce(current_setting('app.event_note', true), '')), ''));
  end if;
  return new;
end $$;

-- 7. Change an order. One transaction, the order row is locked, and the allowed moves are checked here
--    (the admin screens show the same rules, but this is the one that counts).
--    p = { order_no, status?, event_note?, tracking_code?, supplier_order_ref?, payment_status?, admin_note?, fulfillment_cost? }
--    Only the keys present are changed. Errors are raised as 'ADMIN_ERROR:<code>[:<detail>]'.
create or replace function admin_update_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order orders%rowtype;
  v_status order_status;
  v_payment payment_status;
  v_cost numeric;
  v_text text;
begin
  select * into v_order from orders where order_no = p->>'order_no' for update;
  if not found then
    raise exception 'ADMIN_ERROR:not_found' using errcode = 'P0001';
  end if;

  -- Check everything before changing anything.
  if p ? 'status' then
    begin
      v_status := (p->>'status')::order_status;
    exception when invalid_text_representation then
      raise exception 'ADMIN_ERROR:invalid_status' using errcode = 'P0001';
    end;
    if v_status <> v_order.status and not (
      (v_order.status = 'pending' and v_status in ('confirmed', 'cancelled')) or
      (v_order.status = 'confirmed' and v_status in ('sent_to_supplier', 'cancelled')) or
      (v_order.status = 'sent_to_supplier' and v_status in ('shipped', 'cancelled')) or
      (v_order.status = 'shipped' and v_status in ('delivered', 'returned')) or
      (v_order.status = 'delivered' and v_status = 'returned')
    ) then
      raise exception 'ADMIN_ERROR:bad_transition:%>%', v_order.status, v_status using errcode = 'P0001';
    end if;
  end if;
  if p ? 'payment_status' then
    begin
      v_payment := (p->>'payment_status')::payment_status;
    exception when invalid_text_representation then
      raise exception 'ADMIN_ERROR:invalid_payment' using errcode = 'P0001';
    end;
  end if;
  if p ? 'fulfillment_cost' and jsonb_typeof(p->'fulfillment_cost') <> 'null' then
    v_cost := (p->>'fulfillment_cost')::numeric;
    if v_cost < 0 or v_cost > 1000000 then
      raise exception 'ADMIN_ERROR:invalid_cost' using errcode = 'P0001';
    end if;
  end if;
  if length(coalesce(p->>'tracking_code', '')) > 80 then raise exception 'ADMIN_ERROR:too_long:tracking_code' using errcode = 'P0001'; end if;
  if length(coalesce(p->>'supplier_order_ref', '')) > 80 then raise exception 'ADMIN_ERROR:too_long:supplier_order_ref' using errcode = 'P0001'; end if;
  if length(coalesce(p->>'event_note', '')) > 200 then raise exception 'ADMIN_ERROR:too_long:event_note' using errcode = 'P0001'; end if;
  if length(coalesce(p->>'admin_note', '')) > 1000 then raise exception 'ADMIN_ERROR:too_long:admin_note' using errcode = 'P0001'; end if;

  if p ? 'tracking_code' then
    update orders set tracking_code = nullif(btrim(p->>'tracking_code'), '') where id = v_order.id;
  end if;
  if p ? 'supplier_order_ref' then
    update orders set supplier_order_ref = nullif(btrim(p->>'supplier_order_ref'), '') where id = v_order.id;
  end if;
  if p ? 'admin_note' then
    update orders set admin_note = nullif(btrim(p->>'admin_note'), '') where id = v_order.id;
  end if;
  if p ? 'fulfillment_cost' then
    update orders set fulfillment_cost = v_cost where id = v_order.id;
  end if;
  if p ? 'payment_status' then
    update orders set payment_status = v_payment where id = v_order.id;
  end if;

  if p ? 'status' and v_status <> v_order.status then
    perform set_config('app.event_note', coalesce(p->>'event_note', ''), true);
    update orders set status = v_status where id = v_order.id;
    -- Cash on delivery is collected when the parcel arrives (unless the admin set the payment status in the same request).
    if v_status = 'delivered' and v_order.payment_method = 'cod' and not (p ? 'payment_status') then
      update orders set payment_status = 'paid' where id = v_order.id and payment_status = 'unpaid';
    end if;
  end if;

  select status::text into v_text from orders where id = v_order.id;
  return jsonb_build_object('order_no', v_order.order_no, 'status', v_text);
end $$;

-- 8. Numbers for the dashboard. Orders are grouped by when they were placed (p_from inclusive, p_to exclusive, null = no limit).
--    realized = delivered, expected = still open, lost = cancelled or returned.
--    profit = product margin + delivery fee collected - fulfillment cost you entered.
--    An item with no cost price counts as zero margin and its order is counted in missing_cost_orders.
create or replace function admin_stats(p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  with o as (
    select o.status, o.total, o.shipping_fee, coalesce(o.fulfillment_cost, 0) as fulfillment_cost,
           coalesce((select sum((i.unit_price - coalesce(i.unit_cost, i.unit_price)) * i.quantity) from order_items i where i.order_id = o.id), 0) as margin,
           exists (select 1 from order_items i where i.order_id = o.id and i.unit_cost is null) as missing_cost
    from orders o
    where (p_from is null or o.created_at >= p_from) and (p_to is null or o.created_at < p_to)
  ), g as (
    select case when status = 'delivered' then 'realized'
                when status in ('pending', 'confirmed', 'sent_to_supplier', 'shipped') then 'expected'
                else 'lost' end as bucket, *
    from o
  ), b as (
    select bucket, jsonb_build_object(
             'orders', count(*), 'revenue', coalesce(sum(total), 0), 'margin', coalesce(sum(margin), 0),
             'delivery_fees', coalesce(sum(shipping_fee), 0), 'fulfillment_cost', coalesce(sum(fulfillment_cost), 0),
             'profit', coalesce(sum(margin + shipping_fee - fulfillment_cost), 0),
             'missing_cost_orders', count(*) filter (where missing_cost)) as j
    from g group by bucket
  )
  select jsonb_build_object(
    'placed', (select count(*) from o),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) as n from o group by status) s), '{}'::jsonb),
    'buckets', coalesce((select jsonb_object_agg(bucket, j) from b), '{}'::jsonb),
    'open_now', coalesce((select jsonb_object_agg(status, n) from (
        select status, count(*) as n from orders where status in ('pending', 'confirmed', 'sent_to_supplier', 'shipped') group by status) s), '{}'::jsonb)
  )
$$;

-- 9. Open orders that have waited too long in their current step. Limits come from app_settings 'ops'.
--    p_only_new = true leaves out the ones already alerted for this step.
create or replace function admin_delayed_orders(p_only_new boolean default false) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select coalesce((select value from app_settings where key = 'ops'), '{}'::jsonb) as v),
  d as (
    select o.id as order_id, o.order_no, o.status, o.customer_name, o.total,
           round((extract(epoch from (now() - coalesce((select max(e.created_at) from order_events e where e.order_id = o.id and e.status = o.status), o.created_at))) / 3600)::numeric, 1) as hours,
           case o.status
             when 'pending' then coalesce((s.v->>'pending_hours')::numeric, 12)
             when 'confirmed' then coalesce((s.v->>'confirmed_hours')::numeric, 24)
             when 'sent_to_supplier' then coalesce((s.v->>'supplier_hours')::numeric, 72)
             when 'shipped' then coalesce((s.v->>'shipped_hours')::numeric, 168)
           end as limit_hours
    from orders o cross join s
    where o.status in ('pending', 'confirmed', 'sent_to_supplier', 'shipped')
  )
  select coalesce(jsonb_agg(to_jsonb(d) order by d.hours desc), '[]'::jsonb)
  from d
  where d.hours >= d.limit_hours
    and (not p_only_new or not exists (select 1 from order_alerts a where a.order_id = d.order_id and a.kind = 'delayed' and a.status = d.status))
$$;

-- 10. Orders not yet sent to the supplier whose product went out of stock, was discontinued or deleted, or whose chosen option is out of stock.
create or replace function admin_unavailable_orders(p_only_new boolean default false) returns jsonb
language sql stable security definer set search_path = public as $$
  with u as (
    select o.id as order_id, o.order_no, o.status, jsonb_agg(distinct i.name_snapshot) as items
    from orders o
    join order_items i on i.order_id = o.id
    left join products p on p.id = i.product_id
    where o.status in ('pending', 'confirmed')
      and (p.id is null or not p.in_stock or p.is_discontinued
           or exists (select 1 from product_variants v where v.id = any (i.variant_ids) and not v.in_stock))
    group by o.id
  )
  select coalesce(jsonb_agg(to_jsonb(u) order by u.order_no), '[]'::jsonb)
  from u
  where not p_only_new or not exists (select 1 from order_alerts a where a.order_id = u.order_id and a.kind = 'unavailable' and a.status = u.status)
$$;

-- 11. Remember which alerts went out. p = [ { order_id, kind, status } ]. Returns how many were new.
create or replace function mark_order_alerts(p jsonb) returns integer
language sql security definer set search_path = public as $$
  with ins as (
    insert into order_alerts (order_id, kind, status)
    select (x->>'order_id')::uuid, x->>'kind', (x->>'status')::order_status from jsonb_array_elements(p) as x
    on conflict do nothing
    returning 1
  )
  select count(*)::integer from ins
$$;

-- 12. Hide products that have been out of stock for the number of days in app_settings 'ops' (auto_hide_days),
--     and show again the ones this rule hid once they are back in stock. Products you hid yourself are never touched.
--     auto_hide_days: 0 = hide as soon as it is out of stock, null = switched off.
create or replace function apply_stock_visibility() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_days integer := nullif(coalesce((select value from app_settings where key = 'ops'), '{}'::jsonb)->>'auto_hide_days', '')::integer;
  v_hidden integer := 0;
  v_shown integer := 0;
begin
  update products set is_visible = true, hidden_reason = null
    where hidden_reason = 'auto_out_of_stock' and in_stock;
  get diagnostics v_shown = row_count;

  if v_days is not null and v_days >= 0 then
    update products set is_visible = false, hidden_reason = 'auto_out_of_stock'
      where is_visible and not in_stock and not is_discontinued
        and out_of_stock_since is not null and out_of_stock_since <= now() - make_interval(days => v_days);
    get diagnostics v_hidden = row_count;
  end if;
  return jsonb_build_object('hidden', v_hidden, 'shown', v_shown, 'auto_hide_days', v_days);
end $$;

-- Only the server (service role key) may call these. Without this, anyone with the public key could.
revoke all on function admin_update_order(jsonb), admin_stats(timestamptz, timestamptz), admin_delayed_orders(boolean),
  admin_unavailable_orders(boolean), mark_order_alerts(jsonb), apply_stock_visibility() from public, anon, authenticated;
grant execute on function admin_update_order(jsonb), admin_stats(timestamptz, timestamptz), admin_delayed_orders(boolean),
  admin_unavailable_orders(boolean), mark_order_alerts(jsonb), apply_stock_visibility() to service_role;
