import { isOrderStatus, type OrderStatus } from "./order-status";

/** Columns (and joined tables) read when an order is shown to its owner. Nothing private is selected. */
export const ORDER_SELECT =
  "order_no, status, payment_method, payment_status, subtotal, shipping_fee, total, tracking_code, shipping_address, customer_name, created_at, " +
  "order_items(id, name_snapshot, variant_label, quantity, unit_price, thumbnail_url), order_events(id, status, note, created_at)";

export interface TrackedItem {
  name: string;
  variantLabel: string | null;
  quantity: number;
  unitPrice: number;
  thumbnailUrl: string | null;
}

export interface TrackedEvent {
  status: OrderStatus;
  at: string;
  note: string | null;
}

/**
 * What a customer may see about an order. It leaves out the cost price, the supplier order reference, email,
 * the full street address and the full phone number: a visitor who knows only a phone number must not learn those.
 */
export interface TrackedOrder {
  orderNo: string;
  status: OrderStatus;
  placedAt: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: number;
  shippingFee: number;
  total: number;
  trackingCode: string | null;
  recipientFirstName: string;
  district: string;
  area: string;
  items: TrackedItem[];
  events: TrackedEvent[];
}

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(rec) : []);

export function toTrackedOrder(raw: unknown): TrackedOrder | null {
  const row = rec(raw);
  const orderNo = text(row.order_no);
  if (!orderNo || !isOrderStatus(row.status)) return null;
  const address = rec(row.shipping_address);
  const fullName = text(address.name) || text(row.customer_name);

  const items: TrackedItem[] = rows(row.order_items)
    .sort((a, b) => num(a.id) - num(b.id))
    .map((i) => ({
      name: text(i.name_snapshot),
      variantLabel: text(i.variant_label) || null,
      quantity: num(i.quantity),
      unitPrice: num(i.unit_price),
      thumbnailUrl: text(i.thumbnail_url) || null,
    }));

  const events: TrackedEvent[] = rows(row.order_events)
    .filter((e) => isOrderStatus(e.status))
    .sort((a, b) => num(a.id) - num(b.id))
    .map((e) => ({ status: e.status as OrderStatus, at: text(e.created_at), note: text(e.note) || null }));

  return {
    orderNo,
    status: row.status,
    placedAt: text(row.created_at),
    paymentMethod: text(row.payment_method) || "cod",
    paymentStatus: text(row.payment_status) || "unpaid",
    subtotal: num(row.subtotal),
    shippingFee: num(row.shipping_fee),
    total: num(row.total),
    trackingCode: text(row.tracking_code) || null,
    recipientFirstName: fullName.split(" ")[0] ?? "",
    district: text(address.district),
    area: text(address.area),
    items,
    events,
  };
}

/** "msb-1001", "MSB 1001", "1001" -> "MSB-1001". Null when it does not look like an order number. */
export function normalizeOrderNo(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const match = /^(?:MSB[-\s]?)?(\d{3,9})$/i.exec(input.trim());
  return match ? `MSB-${match[1]}` : null;
}
