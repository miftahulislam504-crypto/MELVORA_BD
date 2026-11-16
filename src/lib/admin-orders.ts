import { cleanText } from "./checkout";
import { cleanSearch, parsePage } from "./admin-products";
import { isOrderStatus, type OrderStatus } from "./order-status";
import { parseRiskFlags } from "./risk";

export const ORDER_PAGE_SIZE = 20;

export const ORDER_FILTERS = [
  { key: "new", label: "New", statuses: ["pending"] },
  { key: "confirmed", label: "To send", statuses: ["confirmed"] },
  { key: "supplier", label: "At supplier", statuses: ["sent_to_supplier"] },
  { key: "shipped", label: "Shipped", statuses: ["shipped"] },
  { key: "delivered", label: "Delivered", statuses: ["delivered"] },
  { key: "closed", label: "Cancelled / returned", statuses: ["cancelled", "returned"] },
  { key: "all", label: "All", statuses: [] },
] as const satisfies readonly { key: string; label: string; statuses: readonly OrderStatus[] }[];

export type OrderFilterKey = (typeof ORDER_FILTERS)[number]["key"];

export interface OrderListQuery {
  filter: OrderFilterKey;
  q: string;
  page: number;
}

export function parseOrderListQuery(params: { get(name: string): string | null }): OrderListQuery {
  const filter = ORDER_FILTERS.find((f) => f.key === params.get("filter"))?.key ?? "new";
  return { filter, q: cleanSearch(params.get("q")), page: parsePage(params.get("page")) };
}

export const statusesFor = (filter: OrderFilterKey): readonly OrderStatus[] => ORDER_FILTERS.find((f) => f.key === filter)?.statuses ?? [];

// ---------------------------------------------------------------- reading orders

export const ADMIN_LIST_SELECT = "order_no, status, created_at, customer_name, customer_phone, shipping_address, total, payment_status, risk_flags, order_items(quantity)";

export interface AdminListItem {
  orderNo: string;
  status: OrderStatus;
  createdAt: string;
  customerName: string;
  phone: string;
  district: string;
  area: string;
  total: number;
  itemCount: number;
  paymentStatus: string;
  /** Hours in the current step, when that is past the limit. */
  delayedHours: number | null;
  /** An item in this order is out of stock or gone. */
  unavailable: boolean;
  /** Warning signs from checkout (see risk.ts). */
  riskFlags: string[];
}

export interface AdminSupplierOrder {
  supplier: { code: string; name: string };
  status: string;
  supplierOrderId: string | null;
  supplierOrderRef: string | null;
  trackingCode: string | null;
  courier: string | null;
  codAmount: number | null;
  lastError: string | null;
}

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(rec) : []);
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export function toAdminListItem(raw: unknown, delayed: Map<string, number>, unavailable: Set<string>): AdminListItem | null {
  const r = rec(raw);
  const orderNo = text(r.order_no);
  if (!orderNo || !isOrderStatus(r.status)) return null;
  const address = rec(r.shipping_address);
  return {
    orderNo,
    status: r.status,
    createdAt: text(r.created_at),
    customerName: text(r.customer_name),
    phone: text(r.customer_phone),
    district: text(address.district),
    area: text(address.area),
    total: num(r.total),
    itemCount: rows(r.order_items).reduce((n, i) => n + num(i.quantity), 0),
    paymentStatus: text(r.payment_status),
    delayedHours: delayed.get(orderNo) ?? null,
    unavailable: unavailable.has(orderNo),
    riskFlags: parseRiskFlags(r.risk_flags),
  };
}

/** PostgREST gives one supplier as an object (or a one-element list, depending on the version). */
function toSupplier(value: unknown): { code: string; name: string } | null {
  const v = rec(Array.isArray(value) ? value[0] : value);
  const code = text(v.slug);
  return code ? { code, name: text(v.name) || code } : null;
}

export const ADMIN_ORDER_SELECT =
  "order_no, status, payment_method, payment_status, risk_flags, subtotal, shipping_fee, discount_total, total, notes, admin_note, fulfillment_cost, supplier_order_ref, tracking_code, " +
  "customer_name, customer_phone, customer_email, shipping_address, created_at, updated_at, " +
  "order_items(id, variant_ids, name_snapshot, variant_label, quantity, unit_price, unit_cost, thumbnail_url, products(slug, supplier_product_id, product_code, in_stock, is_discontinued, is_visible, cost_price, suppliers(slug, name))), " +
  "order_events(id, status, note, created_at), " +
  "supplier_orders(status, supplier_order_id, supplier_order_ref, tracking_code, courier, cod_amount, last_error, suppliers(slug, name))";

export const VARIANT_SELECT = "id, supplier_variant_id, supplier_attribute_id, option_name, option_value, in_stock";

export interface AdminVariant {
  supplierVariantId: number | null;
  supplierAttributeId: number | null;
  optionName: string;
  optionValue: string;
  inStock: boolean;
}

export interface AdminItem {
  name: string;
  variantLabel: string | null;
  quantity: number;
  unitPrice: number;
  unitCost: number | null;
  thumbnailUrl: string | null;
  /** What the supplier has now. Null when the product no longer exists. */
  product: { slug: string; supplierProductId: number | null; productCode: string | null; inStock: boolean; discontinued: boolean; visible: boolean; costPrice: number | null; /** Which supplier it comes from. Missing in old data. */ supplier?: { code: string; name: string } | null } | null;
  variants: AdminVariant[];
}

export interface AdminOrder {
  orderNo: string;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
  customer: { name: string; phone: string; email: string | null };
  address: { division: string; district: string; area: string; addressLine: string };
  /** Typed by the customer at checkout. */
  customerNote: string | null;
  /** Internal, never shown to the customer. */
  adminNote: string | null;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: number;
  shippingFee: number;
  discount: number;
  total: number;
  fulfillmentCost: number | null;
  supplierOrderRef: string | null;
  trackingCode: string | null;
  items: AdminItem[];
  events: { status: OrderStatus; note: string | null; at: string }[];
  /** Sum of (price - cost) over the items whose cost is known. */
  margin: number;
  /** Some item has no cost on record, so the margin is incomplete. */
  marginIncomplete: boolean;
  /** Warning signs from checkout (see risk.ts). */
  riskFlags: string[];
  /** What each supplier of the order reports (one row per supplier). Missing in old data. */
  supplierOrders?: AdminSupplierOrder[];
}

export function toAdminOrder(raw: unknown, variantRows: unknown[]): AdminOrder | null {
  const r = rec(raw);
  const orderNo = text(r.order_no);
  if (!orderNo || !isOrderStatus(r.status)) return null;
  const address = rec(r.shipping_address);

  const variantById = new Map<number, AdminVariant>();
  for (const v of variantRows.map(rec)) {
    variantById.set(num(v.id), {
      supplierVariantId: numOrNull(v.supplier_variant_id),
      supplierAttributeId: numOrNull(v.supplier_attribute_id),
      optionName: text(v.option_name),
      optionValue: text(v.option_value),
      inStock: v.in_stock === true,
    });
  }

  const items: AdminItem[] = rows(r.order_items)
    .sort((a, b) => num(a.id) - num(b.id))
    .map((i) => {
      const p = Array.isArray(i.products) ? rec(i.products[0]) : rec(i.products);
      const hasProduct = Object.keys(p).length > 0;
      const variantIds = Array.isArray(i.variant_ids) ? i.variant_ids.map(num) : [];
      return {
        name: text(i.name_snapshot),
        variantLabel: text(i.variant_label) || null,
        quantity: num(i.quantity),
        unitPrice: num(i.unit_price),
        unitCost: numOrNull(i.unit_cost),
        thumbnailUrl: text(i.thumbnail_url) || null,
        product: hasProduct
          ? { slug: text(p.slug), supplierProductId: numOrNull(p.supplier_product_id), productCode: text(p.product_code) || null, inStock: p.in_stock === true, discontinued: p.is_discontinued === true, visible: p.is_visible === true, costPrice: numOrNull(p.cost_price), supplier: toSupplier(p.suppliers) }
          : null,
        variants: variantIds.map((id) => variantById.get(id)).filter((v): v is AdminVariant => v !== undefined),
      };
    });

  const events = rows(r.order_events)
    .filter((e) => isOrderStatus(e.status))
    .sort((a, b) => num(a.id) - num(b.id))
    .map((e) => ({ status: e.status as OrderStatus, note: text(e.note) || null, at: text(e.created_at) }));

  return {
    orderNo,
    status: r.status,
    createdAt: text(r.created_at),
    updatedAt: text(r.updated_at),
    customer: { name: text(r.customer_name), phone: text(r.customer_phone), email: text(r.customer_email) || null },
    address: { division: text(address.division), district: text(address.district), area: text(address.area), addressLine: text(address.address_line) },
    customerNote: text(r.notes) || null,
    adminNote: text(r.admin_note) || null,
    paymentMethod: text(r.payment_method) || "cod",
    paymentStatus: text(r.payment_status) || "unpaid",
    subtotal: num(r.subtotal),
    shippingFee: num(r.shipping_fee),
    discount: num(r.discount_total),
    total: num(r.total),
    fulfillmentCost: numOrNull(r.fulfillment_cost),
    supplierOrderRef: text(r.supplier_order_ref) || null,
    trackingCode: text(r.tracking_code) || null,
    items,
    events,
    margin: items.reduce((sum, i) => (i.unitCost === null ? sum : sum + (i.unitPrice - i.unitCost) * i.quantity), 0),
    marginIncomplete: items.some((i) => i.unitCost === null),
    riskFlags: parseRiskFlags(r.risk_flags),
    supplierOrders: rows(r.supplier_orders).flatMap((so) => {
      const supplier = toSupplier(so.suppliers);
      if (!supplier) return [];
      return [{
        supplier,
        status: text(so.status),
        supplierOrderId: text(so.supplier_order_id) || null,
        supplierOrderRef: text(so.supplier_order_ref) || null,
        trackingCode: text(so.tracking_code) || null,
        courier: text(so.courier) || null,
        codAmount: numOrNull(so.cod_amount),
        lastError: text(so.last_error) || null,
      }];
    }),
  };
}

/** Ids of every option chosen in the given order rows, so their supplier ids can be looked up in one query. */
export function variantIdsOf(raw: unknown): number[] {
  const ids = new Set<number>();
  for (const item of rows(rec(raw).order_items)) if (Array.isArray(item.variant_ids)) for (const v of item.variant_ids) if (Number.isInteger(Number(v)) && Number(v) > 0) ids.add(Number(v));
  return [...ids];
}

// ---------------------------------------------------------------- changing orders

const PAYMENT_STATUSES = ["unpaid", "pending_verification", "paid", "refunded"];

export type OrderUpdateResult = { ok: true; payload: Record<string, unknown> } | { ok: false; message: string };

/**
 * What the admin screen may send, to the payload admin_update_order expects. Only keys that are present are changed;
 * an empty string clears a text field, null clears the cost.
 */
export function validateOrderUpdate(raw: unknown): OrderUpdateResult {
  const r = rec(raw);
  const payload: Record<string, unknown> = {};

  if ("status" in r) {
    if (!isOrderStatus(r.status)) return { ok: false, message: "That status is not valid." };
    payload.status = r.status;
  }
  const texts: [string, string, number][] = [
    ["eventNote", "event_note", 200],
    ["trackingCode", "tracking_code", 80],
    ["supplierOrderRef", "supplier_order_ref", 80],
    ["adminNote", "admin_note", 1000],
  ];
  for (const [from, to, max] of texts) {
    if (!(from in r)) continue;
    if (typeof r[from] !== "string") return { ok: false, message: "Text fields must be text." };
    const value = cleanText(r[from], max + 1);
    if (value.length > max) return { ok: false, message: `That text is too long (the limit is ${max} characters).` };
    payload[to] = value;
  }
  if ("paymentStatus" in r) {
    if (typeof r.paymentStatus !== "string" || !PAYMENT_STATUSES.includes(r.paymentStatus)) return { ok: false, message: "That payment status is not valid." };
    payload.payment_status = r.paymentStatus;
  }
  if ("fulfillmentCost" in r) {
    if (r.fulfillmentCost === null) payload.fulfillment_cost = null;
    else if (typeof r.fulfillmentCost === "number" && Number.isFinite(r.fulfillmentCost) && r.fulfillmentCost >= 0 && r.fulfillmentCost <= 1_000_000) payload.fulfillment_cost = Math.round(r.fulfillmentCost * 100) / 100;
    else return { ok: false, message: "The cost must be a number from 0 to 1,000,000." };
  }
  // The note to the customer only means something together with a status change.
  if ("event_note" in payload && !("status" in payload)) delete payload.event_note;

  return Object.keys(payload).length > 0 ? { ok: true, payload } : { ok: false, message: "Nothing to change." };
}
