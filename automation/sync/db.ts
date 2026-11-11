import type { Db } from "../lib/supabase";
import { slugify } from "../lib/slug";
import { absoluteImageUrl, type PendingImage } from "./images";
import type { PreparedProduct } from "./prepare";
import type { PricingRule } from "./pricing";

const PAGE = 1000;

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function fail(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what} failed: ${error.message}`);
}

export interface ExistingProduct {
  id: string;
  slug: string;
  hash: string | null;
  isDiscontinued: boolean;
}

export async function loadExistingProducts(db: Db): Promise<Map<number, ExistingProduct>> {
  const map = new Map<number, ExistingProduct>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("products")
      .select("id, supplier_product_id, slug, content_hash, is_discontinued")
      .order("supplier_product_id")
      .range(from, from + PAGE - 1);
    fail("Loading existing products", error);
    const rows = (data ?? []) as { id: string; supplier_product_id: number; slug: string; content_hash: string | null; is_discontinued: boolean }[];
    for (const r of rows) map.set(r.supplier_product_id, { id: r.id, slug: r.slug, hash: r.content_hash, isDiscontinued: r.is_discontinued });
    if (rows.length < PAGE) break;
  }
  return map;
}

/** Active rules keyed by categories.id; key 0 is the global rule. */
export async function loadPricingRules(db: Db): Promise<Map<number, PricingRule>> {
  const { data, error } = await db.from("pricing_rules").select("category_id, markup_percent, min_margin_amount, rounding_step").eq("is_active", true);
  fail("Loading pricing rules", error);
  const rules = new Map<number, PricingRule>();
  for (const r of (data ?? []) as { category_id: number | null; markup_percent: number; min_margin_amount: number; rounding_step: number }[]) {
    rules.set(r.category_id ?? 0, {
      markupPercent: Number(r.markup_percent),
      minMarginAmount: Number(r.min_margin_amount),
      roundingStep: Number(r.rounding_step),
    });
  }
  return rules;
}

/** Make sure every supplier category exists. Named ones (config/categories.json) are visible; unnamed ones stay hidden. */
export async function ensureCategories(db: Db, seen: Iterable<number>, names: Record<string, string>): Promise<Map<number, number>> {
  const { data, error } = await db.from("categories").select("id, supplier_category_id, name, slug");
  fail("Loading categories", error);
  const rows = (data ?? []) as { id: number; supplier_category_id: number | null; name: string; slug: string }[];
  const bySupplier = new Map(rows.filter((r) => r.supplier_category_id !== null).map((r) => [r.supplier_category_id as number, r]));
  const usedSlugs = new Set(rows.map((r) => r.slug));
  const unique = (base: string, id: number) => {
    let slug = usedSlugs.has(base) ? `${base}-${id}` : base;
    while (usedSlugs.has(slug)) slug += "-x";
    usedSlugs.add(slug);
    return slug;
  };

  const writes: { supplier_category_id: number; name: string; slug: string; is_visible: boolean }[] = [];
  for (const id of seen) {
    const name = typeof names[String(id)] === "string" ? names[String(id)].trim() : "";
    const row = bySupplier.get(id);
    if (name) {
      if (!row || row.name !== name) {
        writes.push({ supplier_category_id: id, name, slug: row?.slug ?? unique(slugify(name) || `category-${id}`, id), is_visible: true });
      }
    } else if (!row) {
      writes.push({ supplier_category_id: id, name: `Category ${id}`, slug: unique(`category-${id}`, id), is_visible: false });
    }
  }
  if (writes.length > 0) {
    const res = await db.from("categories").upsert(writes, { onConflict: "supplier_category_id" });
    fail("Saving categories", res.error);
  }
  const after = await db.from("categories").select("id, supplier_category_id").not("supplier_category_id", "is", null);
  fail("Reloading categories", after.error);
  return new Map(((after.data ?? []) as { id: number; supplier_category_id: number }[]).map((r) => [r.supplier_category_id, r.id]));
}

export interface ImageRow {
  id: number;
  product_id: string;
  source_url: string | null;
  url: string;
  thumb_url: string | null;
  sort_order: number;
  is_mirrored: boolean;
}

export async function loadImages(db: Db, productIds: string[]): Promise<Map<string, ImageRow[]>> {
  const map = new Map<string, ImageRow[]>();
  for (const ids of chunk(productIds, 100)) {
    const { data, error } = await db.from("product_images").select("id, product_id, source_url, url, thumb_url, sort_order, is_mirrored").in("product_id", ids);
    fail("Loading images", error);
    for (const r of (data ?? []) as ImageRow[]) map.set(r.product_id, [...(map.get(r.product_id) ?? []), r]);
  }
  return map;
}

export interface WriteItem {
  prepared: PreparedProduct;
  slug: string;
  thumbnailUrl: string | null;
}

/** Insert or update products; returns supplier id -> our product id. */
export async function upsertProducts(db: Db, items: WriteItem[]): Promise<Map<number, string>> {
  const ids = new Map<number, string>();
  const now = new Date().toISOString();
  for (const batch of chunk(items, 200)) {
    const rows = batch.map(({ prepared, slug, thumbnailUrl }) => ({
      supplier_product_id: prepared.supplierProductId,
      slug,
      ...prepared.row,
      thumbnail_url: thumbnailUrl,
      content_hash: prepared.hash,
      last_synced_at: now,
    }));
    const { data, error } = await db.from("products").upsert(rows, { onConflict: "supplier_product_id" }).select("id, supplier_product_id");
    fail("Saving products", error);
    for (const r of (data ?? []) as { id: string; supplier_product_id: number }[]) ids.set(r.supplier_product_id, r.id);
  }
  return ids;
}

export async function replaceVariants(db: Db, items: { productId: string; prepared: PreparedProduct }[]): Promise<void> {
  for (const batch of chunk(items, 100)) {
    const del = await db.from("product_variants").delete().in("product_id", batch.map((b) => b.productId));
    fail("Clearing variants", del.error);
  }
  const rows = items.flatMap(({ productId, prepared }) => prepared.variants.map((v) => ({ product_id: productId, ...v, in_stock: true })));
  for (const batch of chunk(rows, 500)) {
    const ins = await db.from("product_variants").insert(batch);
    fail("Saving variants", ins.error);
  }
}

/** Add image rows that are new, drop ones the supplier removed, fix ordering. Existing rows keep their mirrored state. */
export async function reconcileImages(
  db: Db,
  imageBase: string,
  items: { productId: string; prepared: PreparedProduct }[],
  existing: Map<string, ImageRow[]>,
): Promise<void> {
  const inserts: { product_id: string; url: string; source_url: string; sort_order: number; is_mirrored: boolean }[] = [];
  const deletes: number[] = [];
  const reorders: { id: number; sort_order: number }[] = [];

  for (const { productId, prepared } of items) {
    const current = new Map((existing.get(productId) ?? []).map((r) => [r.source_url, r]));
    prepared.imagePaths.forEach((path, index) => {
      const row = current.get(path);
      if (!row) inserts.push({ product_id: productId, url: absoluteImageUrl(imageBase, path), source_url: path, sort_order: index, is_mirrored: false });
      else if (row.sort_order !== index) reorders.push({ id: row.id, sort_order: index });
    });
    for (const row of existing.get(productId) ?? []) {
      if (row.source_url && !prepared.imagePaths.includes(row.source_url)) deletes.push(row.id);
    }
  }
  for (const batch of chunk(deletes, 200)) fail("Removing images", (await db.from("product_images").delete().in("id", batch)).error);
  for (const batch of chunk(inserts, 500)) fail("Saving images", (await db.from("product_images").insert(batch)).error);
  for (const r of reorders) fail("Reordering images", (await db.from("product_images").update({ sort_order: r.sort_order }).eq("id", r.id)).error);
}

export async function markDiscontinued(db: Db, supplierIds: number[]): Promise<void> {
  for (const batch of chunk(supplierIds, 200)) {
    fail("Marking discontinued", (await db.from("products").update({ is_discontinued: true, in_stock: false }).in("supplier_product_id", batch)).error);
  }
}

export async function loadPendingImages(db: Db, limit: number): Promise<PendingImage[]> {
  const { data, error } = await db
    .from("product_images")
    .select("id, product_id, source_url, url, sort_order, mirror_attempts, products!inner(is_discontinued)")
    .eq("is_mirrored", false)
    .lt("mirror_attempts", 3)
    .eq("products.is_discontinued", false)
    .order("sort_order")
    .order("id")
    .limit(limit);
  fail("Loading pending images", error);
  return (data ?? []) as unknown as PendingImage[];
}

export async function countPendingImages(db: Db): Promise<number> {
  const { count, error } = await db.from("product_images").select("id", { count: "exact", head: true }).eq("is_mirrored", false).lt("mirror_attempts", 3);
  fail("Counting pending images", error);
  return count ?? 0;
}

export async function startRun(db: Db, kind: "full" | "stock"): Promise<number> {
  const { data, error } = await db.from("sync_runs").insert({ kind, status: "running" }).select("id").single();
  fail("Starting sync log", error);
  return (data as { id: number }).id;
}

export async function finishRun(db: Db, id: number, patch: Record<string, unknown>): Promise<void> {
  fail("Finishing sync log", (await db.from("sync_runs").update({ ...patch, finished_at: new Date().toISOString() }).eq("id", id)).error);
}
