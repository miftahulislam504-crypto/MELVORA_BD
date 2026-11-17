import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ADMIN_LIST_SELECT, ADMIN_ORDER_SELECT, ORDER_PAGE_SIZE, statusesFor, toAdminListItem, toAdminOrder, VARIANT_SELECT, variantIdsOf, type AdminListItem, type AdminOrder, type OrderListQuery } from "./admin-orders";
import { isMissingColumnError, PRODUCT_PAGE_SIZE, PRODUCT_SELECT, PRODUCT_SELECT_BASIC, toAdminProduct, type AdminProduct, type ProductListQuery } from "./admin-products";
import { parseDelayed, parseStats, parseSyncRuns, parseUnavailable, rangeBounds, toContentCounts, type ContentCounts, type DashboardData, type RangeKey } from "./admin-stats";
import { normalizeOrderNo } from "./order-view";
import { DEFAULT_OPS, parseOpsSettings, toStoredOps, type OpsSettings } from "./ops-settings";
import { normalizeBdPhone } from "./phone";

type Db = SupabaseClient;

/** Orders with their supplier-side details, in one go (the chosen options are looked up in a second query). */
async function withVariants(db: Db, rows: unknown[]): Promise<AdminOrder[]> {
  const ids = [...new Set(rows.flatMap((r) => variantIdsOf(r)))];
  let variants: unknown[] = [];
  if (ids.length > 0) {
    const { data, error } = await db.from("product_variants").select(VARIANT_SELECT).in("id", ids);
    if (error) throw new Error(`variants: ${error.message}`);
    variants = (data ?? []) as unknown[];
  }
  return rows.map((r) => toAdminOrder(r, variants)).filter((o): o is AdminOrder => o !== null);
}

export async function getOrder(db: Db, rawOrderNo: string): Promise<AdminOrder | null> {
  const orderNo = normalizeOrderNo(rawOrderNo);
  if (!orderNo) return null;
  const { data, error } = await db.from("orders").select(ADMIN_ORDER_SELECT).eq("order_no", orderNo).maybeSingle();
  if (error) throw new Error(`order: ${error.message}`);
  return data ? ((await withVariants(db, [data]))[0] ?? null) : null;
}

/** Confirmed orders waiting to be placed with the supplier, oldest first. */
export async function getQueue(db: Db): Promise<AdminOrder[]> {
  const { data, error } = await db.from("orders").select(ADMIN_ORDER_SELECT).eq("status", "confirmed").order("created_at", { ascending: true }).limit(30);
  if (error) throw new Error(`queue: ${error.message}`);
  return withVariants(db, (data ?? []) as unknown[]);
}

async function rpcList(db: Db, fn: string): Promise<unknown> {
  const { data, error } = await db.rpc(fn);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

export async function listOrders(db: Db, query: OrderListQuery): Promise<{ items: AdminListItem[]; total: number; page: number; pageSize: number }> {
  const from = (query.page - 1) * ORDER_PAGE_SIZE;
  let request = db.from("orders").select(ADMIN_LIST_SELECT, { count: "exact" }).order("created_at", { ascending: false }).range(from, from + ORDER_PAGE_SIZE - 1);
  const statuses = statusesFor(query.filter);
  if (statuses.length > 0) request = request.in("status", [...statuses]);
  if (query.q) {
    const conditions = [`customer_name.ilike.%${query.q}%`, `customer_phone.ilike.%${query.q}%`, `order_no.ilike.%${query.q}%`];
    const phone = normalizeBdPhone(query.q);
    if (phone) conditions.push(`customer_phone.eq.${phone}`);
    const orderNo = normalizeOrderNo(query.q);
    if (orderNo) conditions.push(`order_no.eq.${orderNo}`);
    request = request.or(conditions.join(","));
  }
  const [{ data, error, count }, delayedRaw, unavailableRaw] = await Promise.all([request, rpcList(db, "admin_delayed_orders"), rpcList(db, "admin_unavailable_orders")]);
  if (error) throw new Error(`orders: ${error.message}`);

  const delayed = new Map(parseDelayed(delayedRaw).map((d) => [d.orderNo, d.hours]));
  const unavailable = new Set(parseUnavailable(unavailableRaw).map((u) => u.orderNo));
  const items = ((data ?? []) as unknown[]).map((r) => toAdminListItem(r, delayed, unavailable)).filter((i): i is AdminListItem => i !== null);
  return { items, total: count ?? items.length, page: query.page, pageSize: ORDER_PAGE_SIZE };
}

/** Visible products with / without their own AI text. Null when the text columns are not there yet (migration 0012 not run). */
export async function getContentCounts(db: Db): Promise<ContentCounts | null> {
  const visible = () => db.from("products").select("id", { count: "exact", head: true }).eq("is_visible", true).eq("is_discontinued", false);
  const [total, done, stuck] = await Promise.all([
    visible(),
    visible().not("seo_description_en", "is", null),
    visible().is("seo_description_en", null).gte("seo_attempts", 3),
  ]);
  if (total.error || done.error || stuck.error) return null;
  return toContentCounts(total.count ?? 0, done.count ?? 0, stuck.count ?? 0);
}

export async function getDashboard(db: Db, range: RangeKey, now = new Date()): Promise<DashboardData> {
  const { from, to } = rangeBounds(range, now);
  const [statsRaw, delayedRaw, unavailableRaw, runs, outOfStock, autoHidden, hidden, content] = await Promise.all([
    db.rpc("admin_stats", { p_from: from, p_to: to }),
    rpcList(db, "admin_delayed_orders"),
    rpcList(db, "admin_unavailable_orders"),
    db.from("sync_runs").select("kind, status, started_at, finished_at, products_seen, products_changed, error").order("id", { ascending: false }).limit(5),
    db.from("products").select("id", { count: "exact", head: true }).eq("is_visible", true).eq("in_stock", false).eq("is_discontinued", false),
    db.from("products").select("id", { count: "exact", head: true }).eq("hidden_reason", "auto_out_of_stock"),
    db.from("products").select("id", { count: "exact", head: true }).eq("is_visible", false).eq("is_discontinued", false).or("hidden_reason.is.null,hidden_reason.eq.manual"),
    getContentCounts(db),
  ]);
  if (statsRaw.error) throw new Error(`admin_stats: ${statsRaw.error.message}`);
  return {
    range,
    stats: parseStats(statsRaw.data),
    delayed: parseDelayed(delayedRaw),
    unavailable: parseUnavailable(unavailableRaw),
    syncRuns: parseSyncRuns(runs.data),
    products: { outOfStock: outOfStock.count ?? 0, autoHidden: autoHidden.count ?? 0, hidden: hidden.count ?? 0 },
    content,
  };
}

export async function listProducts(db: Db, query: ProductListQuery): Promise<{ items: AdminProduct[]; total: number; page: number; pageSize: number }> {
  const from = (query.page - 1) * PRODUCT_PAGE_SIZE;
  const run = (columns: string) => {
    let request = db.from("products").select(columns, { count: "exact" }).eq("is_discontinued", false).order("updated_at", { ascending: false }).range(from, from + PRODUCT_PAGE_SIZE - 1);
    switch (query.filter) {
      case "visible": request = request.eq("is_visible", true); break;
      case "hidden": request = request.eq("is_visible", false); break;
      case "auto_hidden": request = request.eq("hidden_reason", "auto_out_of_stock"); break;
      case "out_of_stock": request = request.eq("in_stock", false); break;
      case "featured": request = request.eq("is_featured", true); break;
      case "flash": request = request.eq("is_flash_deal", true); break;
      case "best": request = request.eq("is_best_seller", true); break;
      // Product text job (migration 0012): visible products without / with their own AI title and descriptions.
      case "no_text": request = request.eq("is_visible", true).is("seo_description_en", null); break;
      case "text_done": request = request.eq("is_visible", true).not("seo_description_en", "is", null); break;
    }
    if (query.q) request = request.or(`name.ilike.%${query.q}%,product_code.ilike.%${query.q}%`);
    return request;
  };
  let { data, error, count } = await run(PRODUCT_SELECT);
  // Before migration 0011 the new columns do not exist: show the list as it was (the filters "flash" and "best" are empty then).
  if (error && isMissingColumnError(error)) {
    if (query.filter === "flash" || query.filter === "best") return { items: [], total: 0, page: query.page, pageSize: PRODUCT_PAGE_SIZE };
    ({ data, error, count } = await run(PRODUCT_SELECT_BASIC));
  }
  // The text filters need migration 0012: before it the columns do not exist, so there is nothing to list.
  if (error && isMissingColumnError(error) && (query.filter === "no_text" || query.filter === "text_done")) return { items: [], total: 0, page: query.page, pageSize: PRODUCT_PAGE_SIZE };
  if (error) throw new Error(`products: ${error.message}`);
  const items = ((data ?? []) as unknown[]).map(toAdminProduct).filter((p): p is AdminProduct => p !== null);
  return { items, total: count ?? items.length, page: query.page, pageSize: PRODUCT_PAGE_SIZE };
}

export async function getSettings(db: Db): Promise<OpsSettings> {
  const { data, error } = await db.from("app_settings").select("value").eq("key", "ops").maybeSingle();
  if (error) throw new Error(`settings: ${error.message}`);
  return data ? parseOpsSettings((data as { value: unknown }).value) : DEFAULT_OPS;
}

export async function saveSettings(db: Db, settings: OpsSettings): Promise<void> {
  const { error } = await db.from("app_settings").upsert({ key: "ops", value: toStoredOps(settings), updated_at: new Date().toISOString() });
  if (error) throw new Error(`settings save: ${error.message}`);
}

/**
 * Pick which product of each look-alike group the shop lists (migration 0015). Best effort: it never throws, because the hide or show
 * that triggered it has already been saved, and before migration 0015 the function simply does not exist.
 */
export async function refreshGroupHeads(db: Db): Promise<void> {
  try {
    await db.rpc("refresh_group_heads");
  } catch {
    // ignored on purpose
  }
}

export async function applyStockRule(db: Db): Promise<{ hidden: number; shown: number }> {
  const { data, error } = await db.rpc("apply_stock_visibility");
  if (error) throw new Error(`apply_stock_visibility: ${error.message}`);
  await refreshGroupHeads(db);
  const r = (data ?? {}) as { hidden?: number; shown?: number };
  return { hidden: Number(r.hidden ?? 0), shown: Number(r.shown ?? 0) };
}
