import { isOrderStatus, type OrderStatus } from "./order-status";

export type RangeKey = "today" | "7d" | "30d" | "all";

export const RANGES: { key: RangeKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "all", label: "All time" },
];

export const isRangeKey = (v: unknown): v is RangeKey => RANGES.some((r) => r.key === v);

const DAY = 24 * 3600 * 1000;
const DHAKA_OFFSET = 6 * 3600 * 1000; // Bangladesh time is UTC+6 all year

/** Start of the range in Bangladesh time, as an ISO time (the end is open: nothing is in the future). "All time" has no start. */
export function rangeBounds(key: RangeKey, now: Date): { from: string | null; to: string | null } {
  if (key === "all") return { from: null, to: null };
  const startOfToday = Math.floor((now.getTime() + DHAKA_OFFSET) / DAY) * DAY - DHAKA_OFFSET;
  const days = key === "today" ? 0 : key === "7d" ? 6 : 29;
  return { from: new Date(startOfToday - days * DAY).toISOString(), to: null };
}

export interface Bucket {
  orders: number;
  revenue: number;
  margin: number;
  deliveryFees: number;
  fulfillmentCost: number;
  profit: number;
  missingCostOrders: number;
}

export interface DashboardStats {
  placed: number;
  byStatus: Partial<Record<OrderStatus, number>>;
  realized: Bucket;
  expected: Bucket;
  lost: Bucket;
  openNow: Partial<Record<OrderStatus, number>>;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const bucket = (v: unknown): Bucket => {
  const b = rec(v);
  return { orders: num(b.orders), revenue: num(b.revenue), margin: num(b.margin), deliveryFees: num(b.delivery_fees), fulfillmentCost: num(b.fulfillment_cost), profit: num(b.profit), missingCostOrders: num(b.missing_cost_orders) };
};

const counts = (v: unknown): Partial<Record<OrderStatus, number>> => {
  const out: Partial<Record<OrderStatus, number>> = {};
  for (const [k, n] of Object.entries(rec(v))) if (isOrderStatus(k)) out[k] = num(n);
  return out;
};

/** The admin_stats result to typed numbers. Missing parts become zeros. */
export function parseStats(raw: unknown): DashboardStats {
  const r = rec(raw);
  const buckets = rec(r.buckets);
  return { placed: num(r.placed), byStatus: counts(r.by_status), realized: bucket(buckets.realized), expected: bucket(buckets.expected), lost: bucket(buckets.lost), openNow: counts(r.open_now) };
}

/** Profit as a share of revenue, or null when there is no revenue. */
export const profitPercent = (b: Bucket): number | null => (b.revenue > 0 ? Math.round((b.profit / b.revenue) * 100) : null);

// ---------------------------------------------------------------- the rest of the dashboard

export interface DelayedOrder {
  orderNo: string;
  status: OrderStatus;
  customerName: string;
  total: number;
  hours: number;
  limitHours: number;
}

export interface UnavailableOrder {
  orderNo: string;
  status: OrderStatus;
  items: string[];
}

export interface SyncRunInfo {
  kind: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  productsSeen: number;
  productsChanged: number;
  error: string | null;
}

export interface ProductCounts {
  /** Visible but out of stock. */
  outOfStock: number;
  /** Hidden by the stock rule. */
  autoHidden: number;
  /** Hidden by hand. */
  hidden: number;
}

/**
 * How far the AI product text job (Phase 10) has got, over the visible products it works on.
 * `done` have their own title and English + Bengali description, `remaining` do not yet, and `stuck` (part of `remaining`)
 * failed three times on the same supplier text and wait until that text changes or the job is run with --retry-failed.
 */
export interface ContentCounts {
  total: number;
  done: number;
  remaining: number;
  stuck: number;
}

/** Counts from the three database reads, kept in range so the numbers always add up. */
export function toContentCounts(total: number, done: number, stuck: number): ContentCounts {
  const t = Math.max(0, total);
  const d = Math.min(t, Math.max(0, done));
  const remaining = t - d;
  return { total: t, done: d, remaining, stuck: Math.min(remaining, Math.max(0, stuck)) };
}

/** Share of products that have their own text, 0 to 100. */
export const contentPercent = (c: ContentCounts): number => (c.total > 0 ? Math.floor((c.done / c.total) * 100) : 0);

const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(rec) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export function parseDelayed(raw: unknown): DelayedOrder[] {
  return list(raw).flatMap((r) => (isOrderStatus(r.status) && str(r.order_no) ? [{ orderNo: str(r.order_no), status: r.status, customerName: str(r.customer_name), total: num(r.total), hours: num(r.hours), limitHours: num(r.limit_hours) }] : []));
}

export function parseUnavailable(raw: unknown): UnavailableOrder[] {
  return list(raw).flatMap((r) => (isOrderStatus(r.status) && str(r.order_no) ? [{ orderNo: str(r.order_no), status: r.status, items: Array.isArray(r.items) ? r.items.filter((i): i is string => typeof i === "string") : [] }] : []));
}

export function parseSyncRuns(raw: unknown): SyncRunInfo[] {
  return list(raw).map((r) => ({ kind: str(r.kind), status: str(r.status), startedAt: str(r.started_at), finishedAt: str(r.finished_at) || null, productsSeen: num(r.products_seen), productsChanged: num(r.products_changed), error: str(r.error) || null }));
}

/** Everything the dashboard screen shows. */
export interface DashboardData {
  range: RangeKey;
  stats: DashboardStats;
  delayed: DelayedOrder[];
  unavailable: UnavailableOrder[];
  syncRuns: SyncRunInfo[];
  products: ProductCounts;
  /** Null when migration 0012 (product text) has not been run yet. */
  content: ContentCounts | null;
}
