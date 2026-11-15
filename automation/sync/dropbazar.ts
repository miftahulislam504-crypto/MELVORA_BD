import { createHash } from "node:crypto";
import { HttpError, sleep, withRetry } from "../lib/retry";
import { categoryIdFromName, toNumber, type NormalizedProduct } from "./normalize";
import type { FetchResult, RawProduct } from "./supplier";

/**
 * DropbazarBD Partner API (https://www.dropbazarbd.com/api/v1).
 * - Auth: `Authorization: Bearer <token>` (token needs the catalog:read ability).
 * - `price` = our cost, `suggested_price` = their recommended selling price.
 * - Reads are limited to 60 requests a minute, so every request is spaced out (see minGapMs).
 */
export interface DropbazarConfig {
  baseUrl: string; // https://www.dropbazarbd.com/api/v1
  token: string;
  /** Page size; the API maximum is 100. */
  perPage?: number;
  /** Minimum gap between two requests, so we stay under 60 a minute. */
  minGapMs?: number;
  fetchImpl?: typeof fetch;
  retryBaseMs?: number;
  maxPages?: number;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const text = (v: unknown): string | null => {
  if (v === null || v === undefined || typeof v === "object") return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
};

async function readMessage(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    try {
      const body: unknown = JSON.parse(raw);
      if (isObject(body) && typeof body.message === "string") return body.message.slice(0, 200);
    } catch {
      /* not JSON */
    }
    return raw.replace(/\s+/g, " ").slice(0, 120);
  } catch {
    return "";
  }
}

/** One authenticated, rate-limited client. Create one per run: the spacing is shared by every request it makes. */
export class DropbazarClient {
  private last = 0;
  constructor(private readonly cfg: DropbazarConfig) {}

  private async pace(): Promise<void> {
    const gap = this.cfg.minGapMs ?? 1100;
    const wait = this.last + gap - Date.now();
    if (wait > 0) await sleep(wait);
    this.last = Date.now();
  }

  async getJson(path: string, params: Record<string, string | number | undefined> = {}): Promise<unknown> {
    const doFetch = this.cfg.fetchImpl ?? fetch;
    const url = new URL(`${this.cfg.baseUrl.replace(/\/+$/, "")}${path}`);
    for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
    return withRetry(
      async () => {
        await this.pace();
        const res = await doFetch(url.toString(), {
          headers: { Authorization: `Bearer ${this.cfg.token}`, Accept: "application/json" },
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) {
          const retryAfter = Number(res.headers.get("retry-after"));
          const detail = await readMessage(res);
          throw new HttpError(`Dropbazar returned HTTP ${res.status} for ${path}${detail ? ` (${detail})` : ""}`, res.status, retryAfter > 0 ? retryAfter * 1000 : undefined);
        }
        const body: unknown = await res.json();
        if (isObject(body) && body.success === false) {
          throw new HttpError(`Dropbazar rejected ${path}: ${typeof body.message === "string" ? body.message.slice(0, 200) : "no message"}`, 422);
        }
        return body;
      },
      { retries: 4, baseMs: this.cfg.retryBaseMs ?? 3000 },
    );
  }
}

/** The docs promise `{ success, data }`; a Laravel paginator would nest the list one level deeper. Accept the usual shapes. */
export function extractItems(body: unknown): { items: RawProduct[]; shape: string } {
  if (Array.isArray(body)) return { items: body.filter(isObject), shape: "[]" };
  if (!isObject(body)) return { items: [], shape: "unknown" };
  const data = body.data;
  if (Array.isArray(data)) return { items: data.filter(isObject), shape: "data[]" };
  if (isObject(data)) {
    for (const key of ["data", "products", "items"]) {
      const inner = data[key];
      if (Array.isArray(inner)) return { items: inner.filter(isObject), shape: `data.${key}[]` };
    }
  }
  if (Array.isArray(body.products)) return { items: body.products.filter(isObject), shape: "products[]" };
  if (isObject(body.products) && Array.isArray(body.products.data)) return { items: body.products.data.filter(isObject), shape: "products.data[]" };
  return { items: [], shape: "unknown" };
}

/** Where the page count lives is not in the docs, so look in the usual places (and fall back to total / per_page). */
export function extractPaging(body: unknown, perPage: number): { lastPage: number | null; hasNext: boolean | null } {
  if (!isObject(body)) return { lastPage: null, hasNext: null };
  const data = isObject(body.data) ? body.data : undefined;
  const holders = [body, isObject(body.meta) ? body.meta : undefined, isObject(body.pagination) ? body.pagination : undefined, data, data && isObject(data.meta) ? data.meta : undefined];

  let lastPage: number | null = null;
  for (const h of holders) {
    const n = Number(h?.last_page);
    if (Number.isInteger(n) && n > 0) {
      lastPage = n;
      break;
    }
  }
  if (lastPage === null) {
    for (const h of holders) {
      const total = Number(h?.total);
      const size = Number(h?.per_page) || perPage;
      if (Number.isFinite(total) && total >= 0 && size > 0 && h?.total !== undefined && h?.total !== null) {
        lastPage = Math.max(1, Math.ceil(total / size));
        break;
      }
    }
  }

  let hasNext: boolean | null = null;
  for (const h of [isObject(body.links) ? body.links : undefined, ...holders]) {
    if (!h) continue;
    const next = "next" in h ? h.next : "next_page_url" in h ? h.next_page_url : undefined;
    if (next === null) hasNext = false;
    else if (typeof next === "string" && next.length > 0) hasNext = true;
    if (hasNext !== null) break;
  }
  return { lastPage, hasNext };
}

/** ISO time the way the docs print it (+00:00), for the updated_since filter. */
export function formatSince(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "+00:00");
}

/** Read every page of /products. Pass updatedSince for an incremental read. A failure on page 1 throws; later it returns what was read with complete=false. */
export async function fetchDropbazarProducts(client: DropbazarClient, cfg: DropbazarConfig, opts: { updatedSince?: string | null } = {}): Promise<FetchResult> {
  const perPage = Math.min(100, Math.max(1, cfg.perPage ?? 100));
  const maxPages = cfg.maxPages ?? 500;
  const byId = new Map<unknown, RawProduct>();
  let lastPage: number | null = null;
  let shape = "unknown";
  let pagesFetched = 0;
  let complete = false;
  let error: string | undefined;

  for (let page = 1; page <= maxPages; page++) {
    let body: unknown;
    try {
      body = await client.getJson("/products", { per_page: perPage, page, updated_since: opts.updatedSince ?? undefined });
    } catch (e) {
      if (page === 1) throw e;
      error = e instanceof Error ? e.message : String(e);
      break;
    }
    pagesFetched++;
    const { items, shape: s } = extractItems(body);
    if (page === 1) shape = s;
    const paging = extractPaging(body, perPage);
    lastPage = paging.lastPage ?? lastPage;
    for (const item of items) byId.set(item.id ?? `${page}:${byId.size}`, item);
    if (items.length === 0 || (lastPage !== null && page >= lastPage) || (lastPage === null && paging.hasNext === false)) {
      complete = true;
      break;
    }
  }
  if (!complete && !error) error = `Stopped after ${maxPages} pages without reaching the last page`;
  return { products: [...byId.values()], pagesFetched, lastPage, complete, shape, error };
}

/** `GET /products/{id}` returns the full product (gallery, description). null when the product no longer exists. */
export async function fetchDropbazarDetail(client: DropbazarClient, id: number): Promise<RawProduct | null> {
  try {
    return extractDetail(await client.getJson(`/products/${id}`));
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return null;
    throw e;
  }
}

export function extractDetail(body: unknown): RawProduct | null {
  if (!isObject(body)) return null;
  const data = body.data;
  if (isObject(data)) return isObject(data.product) ? data.product : data;
  if (isObject(body.product)) return body.product;
  return null;
}

/** Detail over list: a detail value wins unless it is empty and the list row has something. */
export function mergeDetail(list: RawProduct, detail: RawProduct): RawProduct {
  const out: RawProduct = { ...list };
  for (const [key, value] of Object.entries(detail)) {
    const empty = value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
    if (empty && out[key] !== undefined && out[key] !== null) continue;
    out[key] = value;
  }
  return out;
}

/** Mix the supplier's own updated_at into the hash, so an edit on their side (new photo, new text) makes us re-read the detail. */
export function withUpdatedAt(hash: string, raw: RawProduct): string {
  const stamp = text(raw.updated_at);
  return stamp ? createHash("sha256").update(`${hash}|${stamp}`).digest("hex") : hash;
}

// ---------------------------------------------------------------- normalizing

const IN_STOCK_WORDS = new Set(["1", "true", "yes", "available", "in stock", "in_stock", "instock"]);
const OUT_OF_STOCK_WORDS = new Set(["0", "false", "no", "unavailable", "out of stock", "out_of_stock", "outofstock", "stock out", "stockout", "sold out"]);

/** The docs send stock as true/false; a number or a word is understood too. null = unknown. */
export function readStock(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value > 0 : null;
  const t = text(value)?.toLowerCase();
  if (!t) return null;
  if (IN_STOCK_WORDS.has(t)) return true;
  if (OUT_OF_STOCK_WORDS.has(t)) return false;
  return null;
}

interface DropbazarVariant {
  id: number;
  name: string;
  value: string;
  price: number | null;
  inStock: boolean | null;
}

/** `{ id, unit: "Size", attribute: "38", price, stock }`: unit is the option name, attribute is its value. */
function readVariants(value: unknown): DropbazarVariant[] {
  if (!Array.isArray(value)) return [];
  const out: DropbazarVariant[] = [];
  for (const entry of value) {
    if (!isObject(entry)) continue;
    const id = toNumber(entry.id);
    const optionValue = text(entry.attribute ?? entry.value);
    if (id === null || !Number.isInteger(id) || !optionValue || out.some((v) => v.id === id)) continue;
    out.push({ id, name: text(entry.unit ?? entry.name) ?? "Option", value: optionValue, price: toNumber(entry.price), inStock: readStock(entry.stock) });
  }
  return out;
}

function readImages(...lists: unknown[]): string[] {
  const out: string[] = [];
  for (const list of lists) {
    const entries = Array.isArray(list) ? list : list === undefined || list === null ? [] : [list];
    for (const entry of entries) {
      const url = isObject(entry) ? text(entry.url ?? entry.image ?? entry.path ?? entry.src ?? entry.product_image ?? entry.thumbnail) : text(entry);
      if (url && !out.includes(url)) out.push(url);
    }
  }
  return out;
}

/** Plain text becomes paragraphs; anything that already looks like HTML is left for the sanitizer. */
function toHtml(value: string | null): string | null {
  if (!value) return null;
  if (/<\/?[a-z][\s\S]*?>/i.test(value)) return value;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return value
    .split(/\n{2,}/)
    .map((block) => `<p>${esc(block.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** Turn one Dropbazar product (list row, or list row merged with its detail) into the shape the shared sync pipeline uses. */
export function normalizeDropbazarProduct(raw: RawProduct): NormalizedProduct | null {
  const id = toNumber(raw.id);
  const name = text(raw.title ?? raw.name);
  if (id === null || !Number.isInteger(id) || !name) return null;

  const variants = readVariants(raw.variants);
  const variantPrices = variants.flatMap((v) => (v.price !== null && v.price > 0 ? [v.price] : []));
  // `price` is what we pay. Only when it is missing do we fall back to the cheapest variant.
  const productPrice = toNumber(raw.price);
  const cost = productPrice !== null && productPrice > 0 ? productPrice : variantPrices.length > 0 ? Math.min(...variantPrices) : null;
  const suggested = toNumber(raw.suggested_price);

  // Stock: the product flag, but never "in stock" when every variant is known to be out.
  let stockAvailable = readStock(raw.stock);
  if (variants.length > 0) {
    if (variants.every((v) => v.inStock === false)) stockAvailable = false;
    else if (stockAvailable === null && variants.some((v) => v.inStock === true)) stockAvailable = true;
  }

  const categories = Array.isArray(raw.categories) ? raw.categories.filter(isObject) : [];
  const firstCategory = categories[0];
  const categoryName = firstCategory
    ? text(firstCategory.name ?? firstCategory.title)
    : isObject(raw.category)
      ? text(raw.category.name ?? raw.category.title)
      : text(raw.category);
  const categoryId = firstCategory ? toNumber(firstCategory.id) : toNumber(raw.category_id ?? (isObject(raw.category) ? raw.category.id : null));

  const thumbnail = text(raw.thumbnail ?? raw.thumbnail_url);
  const imagePaths = readImages(thumbnail, raw.images, raw.gallery, raw.product_images);

  const inactive = [raw.is_active, raw.active, raw.is_published, raw.is_available].some((flag) => flag === false || flag === 0 || flag === "0");

  return {
    supplierProductId: id,
    supplierCategoryId: categoryId ?? (categoryName ? categoryIdFromName(categoryName) : null),
    productCode: text(raw.sku ?? raw.product_code ?? raw.code),
    name,
    supplierSlug: text(raw.slug),
    descriptionHtml: toHtml(text(raw.description ?? raw.details)),
    supplierPrice: cost,
    supplierDiscount: null,
    costPrice: cost,
    suggestedPrice: suggested !== null && suggested > 0 ? suggested : null,
    supplierStatus: null,
    stockQty: null,
    imagePaths,
    thumbnailPath: thumbnail,
    variantIds: [],
    attributeId: null,
    categoryName,
    namedVariants: variants.map((v) => ({ id: v.id, name: v.name, value: v.value, ...(v.inStock === null ? {} : { inStock: v.inStock }) })),
    statusText: inactive ? "inactive" : typeof raw.status === "string" ? text(raw.status) : null,
    stockAvailable,
  };
}

/** Facts about the real response that help to check the mapping in a dry run. */
export function dropbazarDiagnostics(raws: RawProduct[]): Record<string, unknown> {
  let withoutSuggested = 0;
  let variantPriceDiffers = 0;
  let multiCategory = 0;
  let withDescription = 0;
  let withGallery = 0;
  let stockIsBoolean = 0;
  const examples: string[] = [];
  for (const raw of raws) {
    if (!(toNumber(raw.suggested_price) && (toNumber(raw.suggested_price) as number) > 0)) withoutSuggested++;
    const cost = toNumber(raw.price);
    const differs = readVariants(raw.variants).some((v) => v.price !== null && cost !== null && v.price !== cost);
    if (differs) {
      variantPriceDiffers++;
      if (examples.length < 3) examples.push(`${String(raw.id)} ${text(raw.title ?? raw.name) ?? ""}`.trim());
    }
    if (Array.isArray(raw.categories) && raw.categories.length > 1) multiCategory++;
    if (text(raw.description ?? raw.details)) withDescription++;
    if (readImages(raw.images, raw.gallery, raw.product_images).length > 0) withGallery++;
    if (typeof raw.stock === "boolean") stockIsBoolean++;
  }
  return { listRows: raws.length, withoutSuggestedPrice: withoutSuggested, variantPriceDiffersFromProduct: variantPriceDiffers, variantPriceExamples: examples, multiCategory, listHasDescription: withDescription, listHasGallery: withGallery, stockIsBoolean };
}
