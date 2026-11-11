-- MIx Shop BD: Phase 3 additions (cart, checkout, orders, tracking, customer account). Run after 0003_storefront.sql.
-- Safe to run twice.

-- Double-tap protection: the checkout sends one key per attempt, so a second tap never makes a second order.
alter table orders add column if not exists idempotency_key text;
create unique index if not exists orders_idempotency_key_idx on orders (idempotency_key) where idempotency_key is not null;
create index if not exists orders_customer_idx on orders (customer_id, created_at desc) where customer_id is not null;
create index if not exists orders_phone_recent_idx on orders (customer_phone, created_at desc);

-- A product can have several option groups (Size, Colour). order_items.variant_id holds only one, so keep every chosen id.
alter table order_items add column if not exists variant_ids bigint[] not null default '{}';
alter table order_items add column if not exists thumbnail_url text;

-- One saved (default) address per customer.
create unique index if not exists addresses_one_default_idx on addresses (customer_id) where is_default;
create index if not exists addresses_customer_idx on addresses (customer_id);

-- Every status change writes a timeline entry, so editing orders.status in the Supabase table editor
-- (before the Phase 4 admin panel exists) still updates what the customer sees on the tracking page.
create or replace function log_order_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into order_events (order_id, status) values (new.id, new.status);
  end if;
  return new;
end $$;

drop trigger if exists orders_status_event on orders;
create trigger orders_status_event after update of status on orders
  for each row execute function log_order_status();

-- Create an order in one transaction. Prices, stock and variants are read from the database here;
-- nothing the browser says about prices is trusted.
--
-- p = {
--   idempotency_key, customer_id (optional), customer_name, customer_phone, customer_email (optional),
--   shipping_address {name, phone, division, district, area, address_line}, notes (optional),
--   shipping_fee, expected_total (optional: the total the customer saw),
--   items: [ { product_id, variant_ids: [..], quantity } ]
-- }
-- Errors are raised as 'ORDER_ERROR:<code>[:<detail>]' and mapped to friendly messages by the app.
create or replace function create_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c_max_lines constant int := 20;
  c_max_qty constant int := 10;
  c_hourly_limit constant int := 5;

  v_key text := nullif(btrim(p->>'idempotency_key'), '');
  v_name text := nullif(btrim(p->>'customer_name'), '');
  v_phone text := nullif(btrim(p->>'customer_phone'), '');
  v_email text := nullif(btrim(p->>'customer_email'), '');
  v_notes text := nullif(btrim(p->>'notes'), '');
  v_address jsonb := p->'shipping_address';
  v_customer uuid := nullif(p->>'customer_id', '')::uuid;
  v_shipping numeric(12,2) := coalesce((p->>'shipping_fee')::numeric, 0);
  v_expected numeric(12,2) := (p->>'expected_total')::numeric;

  v_order orders%rowtype;
  v_item jsonb;
  v_prod products%rowtype;
  v_qty int;
  v_var_ids bigint[];
  v_groups int;
  v_selected_groups int;
  v_bad_variants int;
  v_label text;
  v_thumb text;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal numeric(12,2) := 0;
  v_total numeric(12,2);
  v_line jsonb;
begin
  -- Same key again: hand back the order that already exists.
  if v_key is not null then
    select * into v_order from orders where idempotency_key = v_key;
    if found then
      return jsonb_build_object('id', v_order.id, 'order_no', v_order.order_no, 'subtotal', v_order.subtotal,
        'shipping_fee', v_order.shipping_fee, 'total', v_order.total, 'duplicate', true);
    end if;
  end if;

  if v_name is null or v_phone is null or v_address is null or jsonb_typeof(v_address) <> 'object' then
    raise exception 'ORDER_ERROR:invalid_customer' using errcode = 'P0001';
  end if;
  if v_shipping < 0 or v_shipping > 5000 then
    raise exception 'ORDER_ERROR:invalid_shipping' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p->'items') is distinct from 'array'
     or jsonb_array_length(p->'items') < 1 or jsonb_array_length(p->'items') > c_max_lines then
    raise exception 'ORDER_ERROR:invalid_items' using errcode = 'P0001';
  end if;

  if (select count(*) from orders where customer_phone = v_phone and created_at > now() - interval '1 hour') >= c_hourly_limit then
    raise exception 'ORDER_ERROR:rate_limited' using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty < 1 or v_qty > c_max_qty then
      raise exception 'ORDER_ERROR:invalid_quantity' using errcode = 'P0001';
    end if;

    select * into v_prod from products
      where id = (v_item->>'product_id')::uuid and is_visible and not is_discontinued;
    if not found then
      raise exception 'ORDER_ERROR:product_unavailable' using errcode = 'P0001';
    end if;
    if not v_prod.in_stock then
      raise exception 'ORDER_ERROR:out_of_stock:%', v_prod.name using errcode = 'P0001';
    end if;
    if v_prod.selling_price is null or v_prod.selling_price <= 0 then
      raise exception 'ORDER_ERROR:no_price:%', v_prod.name using errcode = 'P0001';
    end if;

    select coalesce(array_agg(distinct x::bigint order by x::bigint), '{}')
      into v_var_ids
      from jsonb_array_elements_text(coalesce(v_item->'variant_ids', '[]'::jsonb)) as x;

    -- Exactly one option from every option group the product has, and each one must exist and be in stock.
    select count(distinct coalesce(nullif(btrim(option_name), ''), 'Option')) into v_groups
      from product_variants where product_id = v_prod.id and option_value is not null;

    select count(*) filter (where v.id is null or v.product_id <> v_prod.id or v.option_value is null or not v.in_stock)
      into v_bad_variants
      from unnest(v_var_ids) as sel(id) left join product_variants v on v.id = sel.id;
    if v_bad_variants > 0 then
      raise exception 'ORDER_ERROR:variant_unavailable:%', v_prod.name using errcode = 'P0001';
    end if;

    select count(distinct coalesce(nullif(btrim(option_name), ''), 'Option')) into v_selected_groups
      from product_variants where id = any (v_var_ids);
    if v_groups <> coalesce(cardinality(v_var_ids), 0) or v_selected_groups <> coalesce(cardinality(v_var_ids), 0) then
      raise exception 'ORDER_ERROR:variant_required:%', v_prod.name using errcode = 'P0001';
    end if;

    select string_agg(coalesce(nullif(btrim(option_name), ''), 'Option') || ': ' || option_value, ', ' order by option_name, id)
      into v_label
      from product_variants where id = any (v_var_ids);

    select coalesce((select i.url from product_images i where i.product_id = v_prod.id order by i.sort_order, i.id limit 1), v_prod.thumbnail_url)
      into v_thumb;

    v_subtotal := v_subtotal + v_prod.selling_price * v_qty;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', v_prod.id, 'name', v_prod.name, 'label', v_label, 'variant_ids', to_jsonb(v_var_ids),
      'quantity', v_qty, 'price', v_prod.selling_price, 'cost', v_prod.cost_price, 'thumb', v_thumb));
  end loop;

  v_total := v_subtotal + v_shipping;
  if v_expected is not null and v_expected <> v_total then
    raise exception 'ORDER_ERROR:price_changed:%', v_total using errcode = 'P0001';
  end if;

  begin
    insert into orders (customer_id, customer_name, customer_phone, customer_email, shipping_address,
                        subtotal, shipping_fee, total, notes, idempotency_key)
    values (v_customer, v_name, v_phone, v_email, v_address, v_subtotal, v_shipping, v_total, v_notes, v_key)
    returning * into v_order;
  exception when unique_violation then
    -- Two taps arrived together; the other one won.
    select * into v_order from orders where idempotency_key = v_key;
    if found then
      return jsonb_build_object('id', v_order.id, 'order_no', v_order.order_no, 'subtotal', v_order.subtotal,
        'shipping_fee', v_order.shipping_fee, 'total', v_order.total, 'duplicate', true);
    end if;
    raise;
  end;

  for v_line in select * from jsonb_array_elements(v_lines) loop
    insert into order_items (order_id, product_id, variant_id, variant_ids, name_snapshot, variant_label,
                             quantity, unit_price, unit_cost, thumbnail_url)
    values (v_order.id, (v_line->>'product_id')::uuid,
            (select (array(select jsonb_array_elements_text(v_line->'variant_ids')::bigint))[1]),
            array(select jsonb_array_elements_text(v_line->'variant_ids')::bigint),
            v_line->>'name', v_line->>'label', (v_line->>'quantity')::int,
            (v_line->>'price')::numeric, (v_line->>'cost')::numeric, v_line->>'thumb');
  end loop;

  insert into order_events (order_id, status, note) values (v_order.id, 'pending', 'Order placed');

  return jsonb_build_object('id', v_order.id, 'order_no', v_order.order_no, 'subtotal', v_subtotal,
    'shipping_fee', v_shipping, 'total', v_total, 'duplicate', false);
end $$;

-- Only the server (service role key) may create orders. Without this, anyone with the public key could call it.
revoke all on function create_order(jsonb) from public, anon, authenticated;
grant execute on function create_order(jsonb) to service_role;
