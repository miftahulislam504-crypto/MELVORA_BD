import type { SupabaseClient } from "@supabase/supabase-js";
import { buildOrderPayload, checkPlaceable, matchDistrict, matchThana, parseNamedList, readCodAmount, type Named, type PlaceableItem, type PlaceableOrder } from "./dropbazar-order";
import { dataOf, dropbazarCall, DropbazarError, type DropbazarApiConfig } from "./dropbazar-api";
import { canAdvance, isOrderStatus, mapDropbazarStatus, orderStatusFromSuppliers, statusPath, type OrderStatus, type SupplierStatus } from "./dropbazar-webhook";

/**
 * Sending an order to DropbazarBD, cancelling it there, and applying what DropbazarBD reports back.
 * Our order status keeps its own rules (admin_update_order in the database); supplier_orders holds the supplier's side.
 */

export interface Ctx {
  db: SupabaseClient;
  api: DropbazarApiConfig;
}

const SLUG = "dropbazar";
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const money = (n: number) => `৳${n.toLocaleString("en-US")}`;

export type ActionResult =
  | { ok: true; message: string; warning?: string; supplierOrder?: SupplierOrderView }
  | { ok: false; message: string; needsThana?: { districtName: string; options: Named[] } };

export interface SupplierOrderView {
  status: string;
  supplierOrderRef: string | null;
  codAmount: number | null;
}

async function dropbazarSupplierId(db: SupabaseClient): Promise<number> {
  const { data, error } = await db.from("suppliers").select("id").eq("slug", SLUG).maybeSingle();
  if (error) throw new Error(`suppliers: ${error.message}`);
  if (!data) throw new Error("DropbazarBD is not in the suppliers table. Run supabase/migrations/0013_multi_supplier.sql first.");
  return data.id as number;
}

interface Loaded {
  order: PlaceableOrder;
  supplierId: number;
  row: { id: number; status: string; supplier_order_id: string | null; supplier_order_ref: string | null; attempts: number } | null;
}

export async function loadOrderForDropbazar(db: SupabaseClient, orderNo: string): Promise<Loaded | null> {
  const { data, error } = await db
    .from("orders")
    .select("id, order_no, status, payment_method, payment_status, subtotal, shipping_fee, discount_total, total, notes, customer_name, customer_phone, shipping_address, order_items(id, variant_ids, name_snapshot, quantity, unit_price, products(supplier_product_id, suppliers(slug)))")
    .eq("order_no", orderNo)
    .maybeSingle();
  if (error) throw new Error(`order: ${error.message}`);
  if (!data) return null;
  const o = data as Record<string, unknown>;
  const lines = (Array.isArray(o.order_items) ? o.order_items : []).filter(isObject).sort((a, b) => Number(a.id) - Number(b.id));
  const variantIds = [...new Set(lines.flatMap((l) => (Array.isArray(l.variant_ids) ? l.variant_ids.map(Number) : [])).filter(Number.isInteger))];
  const variants = new Map<number, { name: string; value: string }>();
  if (variantIds.length > 0) {
    const res = await db.from("product_variants").select("id, option_name, option_value").in("id", variantIds);
    if (res.error) throw new Error(`variants: ${res.error.message}`);
    for (const v of res.data ?? []) variants.set(Number(v.id), { name: text(v.option_name), value: text(v.option_value) });
  }
  const items: PlaceableItem[] = lines.map((l) => {
    const p = isObject(Array.isArray(l.products) ? l.products[0] : l.products) ? (Array.isArray(l.products) ? l.products[0] : l.products) as Record<string, unknown> : null;
    const sup = p ? (Array.isArray(p.suppliers) ? p.suppliers[0] : p.suppliers) : null;
    const ids = Array.isArray(l.variant_ids) ? l.variant_ids.map(Number) : [];
    return {
      name: text(l.name_snapshot),
      quantity: Number(l.quantity),
      unitPrice: Number(l.unit_price),
      supplierSlug: isObject(sup) ? text(sup.slug) || null : null,
      supplierProductId: p && p.supplier_product_id !== null && p.supplier_product_id !== undefined ? Number(p.supplier_product_id) : null,
      options: ids.map((id) => variants.get(id)).filter((v): v is { name: string; value: string } => !!v && v.name !== "" && v.value !== ""),
    };
  });
  const address = isObject(o.shipping_address) ? o.shipping_address : {};
  const order: PlaceableOrder = {
    orderNo: text(o.order_no),
    status: text(o.status),
    paymentMethod: text(o.payment_method),
    paymentStatus: text(o.payment_status),
    subtotal: Number(o.subtotal),
    shippingFee: Number(o.shipping_fee),
    discount: Number(o.discount_total),
    total: Number(o.total),
    customerName: text(o.customer_name),
    customerPhone: text(o.customer_phone),
    customerNote: text(o.notes) || null,
    address: { district: text(address.district), area: text(address.area), addressLine: text(address.address) },
    items,
  };
  const supplierId = await dropbazarSupplierId(db);
  const rowRes = await db.from("supplier_orders").select("id, status, supplier_order_id, supplier_order_ref, attempts").eq("order_id", text(o.id)).eq("supplier_id", supplierId).maybeSingle();
  if (rowRes.error) throw new Error(`supplier_orders: ${rowRes.error.message}`);
  return { order, supplierId, row: (rowRes.data as Loaded["row"]) ?? null };
}

/** District and thana ids from DropbazarBD's own lists. Returns what a person must choose when the thana cannot be matched. */
async function resolveLocation(api: DropbazarApiConfig, order: PlaceableOrder, chosenThanaId?: number): Promise<{ ok: true; districtId: number; thanaId: number } | Extract<ActionResult, { ok: false }>> {
  const districts = parseNamedList(await dropbazarCall(api, "GET", "/districts"));
  const district = matchDistrict(districts, order.address.district);
  if (!district) return { ok: false, message: `DropbazarBD has no district matching “${order.address.district}”. Place this order by hand.` };
  const thanas = parseNamedList(await dropbazarCall(api, "GET", `/districts/${district.id}/thanas`));
  if (thanas.length === 0) return { ok: false, message: `DropbazarBD lists no thanas for ${district.name}. Place this order by hand.` };
  if (chosenThanaId !== undefined) {
    return thanas.some((t) => t.id === chosenThanaId) ? { ok: true, districtId: district.id, thanaId: chosenThanaId } : { ok: false, message: "That thana is not in the list for this district." };
  }
  const { match } = matchThana(thanas, order.address.area);
  if (match) return { ok: true, districtId: district.id, thanaId: match.id };
  return { ok: false, message: `Choose the thana: the customer typed “${order.address.area}”, which is not an exact match in ${district.name}.`, needsThana: { districtName: district.name, options: thanas } };
}

async function recordFailure(ctx: Ctx, loaded: Loaded, message: string, hard: boolean): Promise<void> {
  const patch = { attempts: (loaded.row?.attempts ?? 0) + 1, last_error: message.slice(0, 300), ...(hard ? { status: "failed" } : {}) };
  await ctx.db.from("supplier_orders").update(patch).eq("id", loaded.row?.id ?? -1);
}

/**
 * Check an order with DropbazarBD without creating anything (POST /orders/preview), or place it (POST /orders).
 * Placing is safe to repeat: external_order_id is our order number, so DropbazarBD returns the same order instead of a second one.
 */
export async function sendToDropbazar(ctx: Ctx, orderNo: string, options: { place: boolean; thanaId?: number }): Promise<ActionResult> {
  const loaded = await loadOrderForDropbazar(ctx.db, orderNo);
  if (!loaded) return { ok: false, message: "That order was not found." };
  const { order, row } = loaded;

  if (row && ["placed", "processing", "shipped", "delivered", "returned", "refunded"].includes(row.status) && row.supplier_order_id) {
    return { ok: true, message: `Already placed with DropbazarBD (order ${row.supplier_order_ref ?? row.supplier_order_id}).`, supplierOrder: { status: row.status, supplierOrderRef: row.supplier_order_ref, codAmount: null } };
  }
  if (row?.status === "cancelled") {
    return { ok: false, message: "This order was cancelled at DropbazarBD, and DropbazarBD would hand back the cancelled one if it were sent again. Place it by hand." };
  }
  const check = checkPlaceable(order);
  if (!check.ok) return check;
  if (!row) return { ok: false, message: "This order has no supplier record. Run supabase/migrations/0013_multi_supplier.sql, then try again." };

  try {
    const location = await resolveLocation(ctx.api, order, options.thanaId);
    if (!location.ok) return location;
    const payload = buildOrderPayload(order, location);

    const preview = dataOf(await dropbazarCall(ctx.api, "POST", "/orders/preview", payload));
    const previewCod = readCodAmount(preview);
    if (previewCod !== null && Math.abs(previewCod - order.total) > 0.5) {
      return { ok: false, message: `DropbazarBD would collect ${money(previewCod)} but the customer was told ${money(order.total)}. Not sent: check the prices and the delivery fee.` };
    }
    if (!options.place) {
      return { ok: true, message: previewCod !== null ? `Looks good. DropbazarBD would collect ${money(previewCod)} in cash.` : "DropbazarBD accepted the details. It did not say the cash amount, so it will be checked when you send." };
    }

    const data = dataOf(await dropbazarCall(ctx.api, "POST", "/orders", payload));
    const d = isObject(data) ? data : {};
    const supplierOrderId = text(d.id);
    const number = text(d.order_number);
    if (!supplierOrderId) throw new DropbazarError("DropbazarBD accepted the order but did not return its id. Do not send again: look for it in the DropbazarBD panel under your order number.", 0);
    const cod = readCodAmount(d);

    const now = new Date().toISOString();
    const saved = await ctx.db.from("supplier_orders").update({ status: "placed", supplier_order_id: supplierOrderId, supplier_order_ref: number || null, cod_amount: cod, placed_at: now, last_event_at: now, attempts: row.attempts + 1, last_error: cod !== null && Math.abs(cod - order.total) > 0.5 ? `DropbazarBD will collect ${money(cod)} but the customer was told ${money(order.total)}` : null }).eq("id", row.id);
    if (saved.error) throw new Error(`saving supplier order: ${saved.error.message}`);

    // Our own order moves to "sent to supplier" through the normal rules; the note shows up on the order timeline.
    const update: Record<string, unknown> = { order_no: order.orderNo, supplier_order_ref: `DropbazarBD ${number || supplierOrderId}`.slice(0, 80), event_note: `Placed with DropbazarBD${number ? ` (order ${number})` : ""}` };
    if (order.status === "confirmed") update.status = "sent_to_supplier";
    const moved = await ctx.db.rpc("admin_update_order", { p: update });
    if (moved.error) throw new Error(`updating order: ${moved.error.message}`);

    const warning = cod !== null && Math.abs(cod - order.total) > 0.5 ? `DropbazarBD will collect ${money(cod)} but the customer was told ${money(order.total)}. Fix it with DropbazarBD or cancel it there.` : undefined;
    return { ok: true, message: `Placed with DropbazarBD${number ? ` as order ${number}` : ""}.`, warning, supplierOrder: { status: "placed", supplierOrderRef: number || null, codAmount: cod } };
  } catch (error) {
    if (error instanceof DropbazarError) {
      await recordFailure(ctx, loaded, error.message, error.status === 422);
      return { ok: false, message: error.message };
    }
    throw error;
  }
}

/** Cancel the DropbazarBD part. Our own order is left as it is: cancel it from the order screen if the customer cancelled. */
export async function cancelAtDropbazar(ctx: Ctx, orderNo: string): Promise<ActionResult> {
  const loaded = await loadOrderForDropbazar(ctx.db, orderNo);
  if (!loaded) return { ok: false, message: "That order was not found." };
  const { row } = loaded;
  if (!row?.supplier_order_id) return { ok: false, message: "This order was not placed with DropbazarBD by the shop." };
  if (row.status === "cancelled") return { ok: true, message: "Already cancelled at DropbazarBD." };
  if (!["placed", "processing"].includes(row.status)) return { ok: false, message: `DropbazarBD only cancels before it ships. This one is ${row.status}.` };
  try {
    await dropbazarCall(ctx.api, "POST", `/orders/${encodeURIComponent(row.supplier_order_id)}/cancel`, {});
  } catch (error) {
    if (error instanceof DropbazarError) return { ok: false, message: error.message };
    throw error;
  }
  const saved = await ctx.db.from("supplier_orders").update({ status: "cancelled", last_event_at: new Date().toISOString(), last_error: null }).eq("id", row.id);
  if (saved.error) throw new Error(`saving supplier order: ${saved.error.message}`);
  return { ok: true, message: "Cancelled at DropbazarBD. Your own order is still open: cancel it from the order screen if the customer cancelled, or send the products from another supplier.", supplierOrder: { status: "cancelled", supplierOrderRef: row.supplier_order_ref, codAmount: null } };
}

// ---- Webhook ----------------------------------------------------------------------------------------------------------------

export interface EventPayload {
  event?: unknown;
  occurred_at?: unknown;
  data?: unknown;
}

/**
 * Apply one DropbazarBD webhook event. Returns a short outcome for the log.
 * Events about orders that did not come from the shop (placed on their website, no external_order_id of ours) are ignored.
 */
export async function applyDropbazarEvent(db: SupabaseClient, payload: EventPayload): Promise<string> {
  const data = isObject(payload.data) ? payload.data : null;
  if (!data) return "ignored: no data";
  const supplierId = await dropbazarSupplierId(db);
  const supplierOrderId = text(data.id);
  const external = text(data.external_order_id);

  // The order is found by DropbazarBD's id when we stored it, otherwise by our own number that we sent as external_order_id.
  let row: { id: number; order_id: string; status: string; supplier_order_id: string | null; supplier_order_ref: string | null } | null = null;
  if (supplierOrderId) {
    const res = await db.from("supplier_orders").select("id, order_id, status, supplier_order_id, supplier_order_ref").eq("supplier_id", supplierId).eq("supplier_order_id", supplierOrderId).maybeSingle();
    if (res.error) throw new Error(`supplier_orders: ${res.error.message}`);
    row = res.data;
  }
  if (!row && external) {
    const ord = await db.from("orders").select("id").eq("order_no", external).maybeSingle();
    if (ord.error) throw new Error(`orders: ${ord.error.message}`);
    if (ord.data) {
      const res = await db.from("supplier_orders").select("id, order_id, status, supplier_order_id, supplier_order_ref").eq("supplier_id", supplierId).eq("order_id", ord.data.id).maybeSingle();
      if (res.error) throw new Error(`supplier_orders: ${res.error.message}`);
      row = res.data;
    }
  }
  if (!row) return "ignored: not an order of the shop";

  const next = mapDropbazarStatus(data);
  if (!next) return `ignored: unknown status ${text(data.status) || text(data.order_process)}`;

  const courier = isObject(data.courier) ? data.courier : {};
  const tracking = text(courier.tracking_code) || text(courier.consignment_id) || null;
  const cod = readCodAmount(data);
  const advance = canAdvance(row.status as SupplierStatus, next);
  const when = text(payload.occurred_at) || new Date().toISOString();

  const patch: Record<string, unknown> = { last_event_at: when };
  if (advance) patch.status = next;
  if (!row.supplier_order_id && supplierOrderId) patch.supplier_order_id = supplierOrderId;
  if (!row.supplier_order_ref && text(data.order_number)) patch.supplier_order_ref = text(data.order_number);
  if (text(courier.name)) patch.courier = text(courier.name).slice(0, 80);
  if (tracking) patch.tracking_code = tracking.slice(0, 80);
  if (cod !== null) patch.cod_amount = cod;
  const saved = await db.from("supplier_orders").update(patch).eq("id", row.id);
  if (saved.error) throw new Error(`saving supplier order: ${saved.error.message}`);
  // A repeat of the status we already hold still re-checks our own order (an earlier delivery may have failed halfway). An older step is dropped.
  if (!advance && row.status !== next) return `kept: ${row.status} (event said ${next})`;

  // Our own order follows when every supplier of the order has got there.
  const all = await db.from("supplier_orders").select("id, status").eq("order_id", row.order_id);
  if (all.error) throw new Error(`supplier_orders: ${all.error.message}`);
  const target = orderStatusFromSuppliers((all.data ?? []).map((r) => (r.id === row.id ? next : (r.status as SupplierStatus))));
  if (!target) return `updated: supplier ${next}`;

  const ord = await db.from("orders").select("status, tracking_code").eq("id", row.order_id).maybeSingle();
  if (ord.error || !ord.data) throw new Error(`orders: ${ord.error?.message ?? "missing"}`);
  const from = ord.data.status;
  if (!isOrderStatus(from)) return `updated: supplier ${next}`;
  const path = statusPath(from as OrderStatus, target);
  const orderNo = await orderNoOf(db, row.order_id);
  const label = `DropbazarBD: ${next}${tracking ? ` (tracking ${tracking})` : ""}${text(data.order_process) === "partial_delivered" ? ". PARTIAL delivery: check the amount collected" : ""}`;
  if (path === null) {
    await db.from("supplier_orders").update({ last_error: `Order is ${from}; DropbazarBD says ${next}. Check this order by hand.` }).eq("id", row.id);
    return `updated: supplier ${next}; order left at ${from}`;
  }
  const single = (all.data ?? []).length === 1;
  for (let i = 0; i < path.length; i++) {
    const step: Record<string, unknown> = { order_no: orderNo, status: path[i], event_note: i === path.length - 1 ? label.slice(0, 200) : "Moved by DropbazarBD update" };
    if (i === 0 && single && tracking && tracking !== ord.data.tracking_code) step.tracking_code = tracking;
    const moved = await db.rpc("admin_update_order", { p: step });
    if (moved.error) throw new Error(`updating order: ${moved.error.message}`);
  }
  if (path.length === 0 && single && tracking && tracking !== ord.data.tracking_code) {
    const moved = await db.rpc("admin_update_order", { p: { order_no: orderNo, tracking_code: tracking } });
    if (moved.error) throw new Error(`updating order: ${moved.error.message}`);
  }
  return `updated: supplier ${next}, order ${target}`;
}

async function orderNoOf(db: SupabaseClient, orderId: string): Promise<string> {
  const { data, error } = await db.from("orders").select("order_no").eq("id", orderId).maybeSingle();
  if (error || !data) throw new Error(`orders: ${error?.message ?? "missing"}`);
  return data.order_no as string;
}
