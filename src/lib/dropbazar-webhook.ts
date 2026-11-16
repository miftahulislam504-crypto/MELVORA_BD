import { safeEqual, signBody } from "./bot/signature";

/**
 * DropbazarBD webhook: checking the signature, reading the event, and deciding what it means for our order.
 * Pure functions only (Web Crypto, so it runs on Cloudflare Workers and in Node); the database work is in dropbazar-actions.ts.
 */

/** DropbazarBD retries for about an hour, and a retry may carry the first timestamp, so the window is wide. The webhook id stops replays. */
const MAX_AGE_SECONDS = 24 * 60 * 60;

/**
 * Header "X-Webhook-Signature: t=<ts>,v1=<hex>", where v1 = HMAC-SHA256(t + "." + raw body, secret).
 * More than one v1 can be present (a secret being rotated), and any one matching is enough.
 */
export async function verifyDropbazarSignature(rawBody: string, header: string | null, secret: string | undefined, nowSeconds = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (!secret || !header) return false;
  const parts = header.split(",").map((p) => p.trim());
  const t = parts.find((p) => p.startsWith("t="))?.slice(2);
  const signatures = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3).toLowerCase()).filter((p) => /^[0-9a-f]{64}$/.test(p));
  if (!t || signatures.length === 0) return false;
  if (/^\d+$/.test(t)) {
    const seconds = t.length > 11 ? Math.floor(Number(t) / 1000) : Number(t); // seconds, or milliseconds
    if (Math.abs(nowSeconds - seconds) > MAX_AGE_SECONDS) return false;
  }
  try {
    const expected = await signBody(`${t}.${rawBody}`, secret);
    return signatures.some((s) => safeEqual(expected, s));
  } catch {
    return false;
  }
}

/** What DropbazarBD reports, in our words. Same words as supplier_orders.status. */
export type SupplierStatus = "pending" | "placed" | "processing" | "shipped" | "delivered" | "returned" | "cancelled" | "refunded" | "failed";

const PUBLIC: Record<string, SupplierStatus> = {
  placed: "placed",
  processing: "processing",
  shipped: "shipped",
  delivered: "delivered",
  returned: "returned",
  cancelled: "cancelled",
  canceled: "cancelled",
  refunded: "refunded",
};

// The mapping table from the DropbazarBD docs (status vs order_process).
const PROCESS: Record<string, SupplierStatus> = {
  pending: "placed",
  accepted: "processing",
  collected: "processing",
  booked: "processing",
  packed: "processing",
  courier_pending: "shipped",
  delivered: "delivered",
  courier_delivered: "delivered",
  partial_delivered: "delivered",
  courier_returned: "returned",
  cancelled: "cancelled",
  courier_cancelled: "cancelled",
  refunded: "refunded",
};

/** The public status when it is one we know, otherwise worked out from order_process. Null for anything new we do not understand. */
export function mapDropbazarStatus(data: { status?: unknown; order_process?: unknown }): SupplierStatus | null {
  const status = typeof data.status === "string" ? PUBLIC[data.status.trim().toLowerCase()] : undefined;
  if (status) return status;
  const process = typeof data.order_process === "string" ? PROCESS[data.order_process.trim().toLowerCase()] : undefined;
  return process ?? null;
}

const RANK: Record<SupplierStatus, number> = { pending: 0, failed: 0, placed: 1, processing: 2, shipped: 3, delivered: 4, returned: 5, cancelled: 5, refunded: 6 };

/**
 * Webhook deliveries can arrive late or twice, so an older step must never undo a newer one (processing after shipped).
 * Moves out of the end states are allowed only where they really happen: delivered then returned or refunded.
 */
export function canAdvance(current: SupplierStatus, next: SupplierStatus): boolean {
  if (current === next) return false;
  if (current === "cancelled" || current === "refunded") return false;
  if (current === "returned") return next === "refunded";
  if (current === "delivered") return next === "returned" || next === "refunded";
  return RANK[next] > RANK[current];
}

// ---- Our order status -----------------------------------------------------------------------------------------------------

export type OrderStatus = "pending" | "confirmed" | "sent_to_supplier" | "shipped" | "delivered" | "cancelled" | "returned";

/** The moves the database allows (admin_update_order). */
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["sent_to_supplier", "cancelled"],
  sent_to_supplier: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && value in NEXT;
}

/** The steps from one order status to another through allowed moves (so confirmed to shipped goes through sent_to_supplier), or null when there is no way. [] means already there. */
export function statusPath(from: OrderStatus, to: OrderStatus): OrderStatus[] | null {
  if (from === to) return [];
  const queue: OrderStatus[][] = [[from]];
  const seen = new Set<OrderStatus>([from]);
  while (queue.length > 0) {
    const path = queue.shift() as OrderStatus[];
    for (const next of NEXT[path[path.length - 1]]) {
      if (seen.has(next)) continue;
      if (next === to) return [...path.slice(1), next];
      seen.add(next);
      queue.push([...path, next]);
    }
  }
  return null;
}

/**
 * Where the whole order stands when it has one row per supplier: it moves on only when every supplier has.
 * Null = no change yet (one supplier shipped, the other has not).
 */
export function orderStatusFromSuppliers(statuses: SupplierStatus[]): OrderStatus | null {
  if (statuses.length === 0) return null;
  const every = (...set: SupplierStatus[]) => statuses.every((s) => set.includes(s));
  const some = (s: SupplierStatus) => statuses.includes(s);
  if (every("cancelled")) return "cancelled";
  if (every("delivered", "returned", "cancelled", "refunded") && some("delivered")) return "delivered";
  if (every("returned", "cancelled", "refunded") && some("returned")) return "returned";
  if (every("shipped", "delivered", "returned") ) return "shipped";
  return null;
}
