import { cleanText } from "./checkout";

export const PRODUCT_PAGE_SIZE = 30;

export const PRODUCT_FILTERS = [
  { key: "all", label: "All" },
  { key: "visible", label: "Visible" },
  { key: "hidden", label: "Hidden" },
  { key: "auto_hidden", label: "Auto-hidden" },
  { key: "out_of_stock", label: "Out of stock" },
  { key: "featured", label: "Featured" },
  { key: "flash", label: "Flash deals" },
  { key: "best", label: "Best sellers" },
  { key: "no_text", label: "No own text yet" },
  { key: "text_done", label: "Text rewritten" },
] as const;

export type ProductFilterKey = (typeof PRODUCT_FILTERS)[number]["key"];

/** Letters and their marks (any language, so Bengali vowel signs stay), digits, space, + and -. Everything else is dropped, so the text is safe inside a search filter. */
export function cleanSearch(value: unknown): string {
  if (typeof value !== "string") return "";
  return cleanText(value.replace(/[^\p{L}\p{M}\p{N} +\-]/gu, " "), 40);
}

export function parsePage(value: string | null, max = 500): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, max) : 1;
}

export interface ProductListQuery {
  filter: ProductFilterKey;
  q: string;
  page: number;
}

export function parseProductListQuery(params: { get(name: string): string | null }): ProductListQuery {
  const filter = PRODUCT_FILTERS.find((f) => f.key === params.get("filter"))?.key ?? "all";
  return { filter, q: cleanSearch(params.get("q")), page: parsePage(params.get("page")) };
}

export interface AdminProduct {
  id: string;
  slug: string;
  name: string;
  productCode: string | null;
  thumbnailUrl: string | null;
  costPrice: number | null;
  sellingPrice: number | null;
  inStock: boolean;
  isVisible: boolean;
  isFeatured: boolean;
  isDiscontinued: boolean;
  /** Homepage flags and rating (migration 0011). Missing columns read as off / not set. */
  isFlashDeal: boolean;
  isBestSeller: boolean;
  ratingAvg: number | null;
  ratingCount: number | null;
  hiddenReason: "manual" | "auto_out_of_stock" | null;
  outOfStockSince: string | null;
  lastSyncedAt: string | null;
}

/** What the admin list reads before migration 0011 has been run. */
export const PRODUCT_SELECT_BASIC: string = "id, slug, name, product_code, thumbnail_url, cost_price, selling_price, in_stock, is_visible, is_featured, is_discontinued, hidden_reason, out_of_stock_since, last_synced_at";
export const PRODUCT_SELECT: string = `${PRODUCT_SELECT_BASIC}, rating_avg, rating_count, is_flash_deal, is_best_seller`;

/** The database says a column is missing: migration 0011 has not been run yet. */
export const isMissingColumnError = (error: { code?: string; message?: string } | null): boolean => Boolean(error && (error.code === "42703" || /column .* does not exist/i.test(error.message ?? "")));

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const money = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

export function toAdminProduct(raw: unknown): AdminProduct | null {
  const r = rec(raw);
  if (typeof r.id !== "string" || typeof r.slug !== "string") return null;
  return {
    id: r.id,
    slug: r.slug,
    name: typeof r.name === "string" ? r.name : "",
    productCode: str(r.product_code),
    thumbnailUrl: str(r.thumbnail_url),
    costPrice: money(r.cost_price),
    sellingPrice: money(r.selling_price),
    inStock: r.in_stock === true,
    isVisible: r.is_visible === true,
    isFeatured: r.is_featured === true,
    isDiscontinued: r.is_discontinued === true,
    isFlashDeal: r.is_flash_deal === true,
    isBestSeller: r.is_best_seller === true,
    ratingAvg: money(r.rating_avg),
    ratingCount: money(r.rating_count),
    hiddenReason: r.hidden_reason === "manual" || r.hidden_reason === "auto_out_of_stock" ? r.hidden_reason : null,
    outOfStockSince: str(r.out_of_stock_since),
    lastSyncedAt: str(r.last_synced_at),
  };
}

/** What the admin may change on a product. Hiding by hand is remembered, so the stock rule never shows it again. */
export function validateProductPatch(raw: unknown): { ok: true; update: Record<string, unknown> } | { ok: false; message: string } {
  const r = rec(raw);
  const update: Record<string, unknown> = {};
  if ("isVisible" in r) {
    if (typeof r.isVisible !== "boolean") return { ok: false, message: "isVisible must be true or false." };
    update.is_visible = r.isVisible;
    update.hidden_reason = r.isVisible ? null : "manual";
  }
  if ("isFeatured" in r) {
    if (typeof r.isFeatured !== "boolean") return { ok: false, message: "isFeatured must be true or false." };
    update.is_featured = r.isFeatured;
  }
  for (const [key, column] of [["isFlashDeal", "is_flash_deal"], ["isBestSeller", "is_best_seller"]] as const) {
    if (key in r) {
      if (typeof r[key] !== "boolean") return { ok: false, message: `${key} must be true or false.` };
      update[column] = r[key];
    }
  }
  // Rating: the shop shows it only when both numbers are set, so they are saved together (or cleared together).
  if ("ratingAvg" in r || "ratingCount" in r) {
    const clear = (v: unknown) => v === null || v === "";
    if (clear(r.ratingAvg) && clear(r.ratingCount)) {
      update.rating_avg = null;
      update.rating_count = null;
    } else {
      const avg = typeof r.ratingAvg === "number" ? Math.round(r.ratingAvg * 10) / 10 : Number.NaN;
      const count = typeof r.ratingCount === "number" ? r.ratingCount : Number.NaN;
      if (!(avg >= 0 && avg <= 5)) return { ok: false, message: "The rating must be a number from 0 to 5." };
      if (!Number.isInteger(count) || count < 0 || count > 10_000_000) return { ok: false, message: "The number of ratings must be a whole number from 0 to 10,000,000." };
      update.rating_avg = avg;
      update.rating_count = count;
    }
  }
  return Object.keys(update).length > 0 ? { ok: true, update } : { ok: false, message: "Nothing to change." };
}
