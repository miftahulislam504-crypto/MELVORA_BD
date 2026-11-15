import { HttpError, sleep, withRetry } from "../lib/retry";
import type { NormalizedProduct } from "./normalize";
import { toNumber } from "./normalize";
import type { FetchResult, RawProduct } from "./supplier";

/**
 * DropbazarBD Partner API (https://www.dropbazarbd.com/api-docs).
 * Base URL https://www.dropbazarbd.com/api/v1, header "Authorization: Bearer <token>", every answer is {"success": true, "data": ...}.
 * Reading is limited to 60 requests a minute; /products takes per_page up to 100.
 *
 * Written from the docs only. The docs do not show the paging envelope or the full product list fields,
 * so every reader below looks in the usual places. The first real run should be a dry run: it prints what the API really sends.
 */

export interface DropbazarConfig {
  baseUrl: string; // https://www.dropbazarbd.com/api/v1
  apiKey: string;
  fetchImpl?: typeof fetch;
  retryBaseMs?: number;
  maxPages?: number;
  perPage?: number;
  /** Pause between pages, to stay under 60 requests a minute. */
  pageDelayMs?: number;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const toText = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s.length > 0 ? s : null;
};

/** true/false, 1/0, "true"/"false", "available"/"out of stock". null = the feed did not say. */
export function toStockFlag(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value > 0;
  const t = toText(value)?.toLowerCase();
  if (!t) return null;
  if (["true", "1", "yes", "available", "in stock", "in_stock", "instock"].includes(t)) return true;
  if (["false", "0", "no", "unavailable", "out of stock", "out_of_stock", "outofstock", "stock out", "sold out"].includes(t)) return false;
  const n = Number(t);
  return Number.isFinite(n) ? n > 0 : null;
}

const firstArray = (...candidates: unknown[]): unknown[] | null => {
  for (const c of candidates) if (Array.isArray(c)) return c;
  return null;
};

/** The product list can sit in data[], data.data[] (Laravel paginator), data.items[] or data.products[]. */
export function extractDropbazarItems(body: unknown): { items: RawProduct[]; shape: string } {
  if (!isObject(body)) return { items: [], shape: "unknown" };
  const data = body.data;
  if (Array.isArray(data)) return { items: data.filter(isObject), shape: "data[]" };
  if (isObject(data)) {
    for (const key of ["data", "items", "products", "results"]) {
      const list = firstArray(data[key]);
      if (list) return { items: list.filter(isObject), shape: `data.${key}[]` };
    }
  }
  for (const key of ["products", "items", "results"]) {
    const list = firstArray(body[key]);
    if (list) return { items: list.filter(isObject), shape: `${key}[]` };
  }
  return { items: [], shape: "unknown" };
}

/** Where the paging facts live is not documented, so look in meta, pagination, the data object and the top level. */
export function extractDropbazarPaging(body: unknown, perPage: number): { lastPage: number | null; endReached: boolean } {
  if (!isObject(body)) return { lastPage: null, endReached: false };
  const data = isObject(body.data) ? body.data : {};
  const holders = [body, isObject(body.meta) ? body.meta : {}, isObject(body.pagination) ? body.pagination : {}, data, isObject(data.meta) ? data.meta : {}, isObject(data.pagination) ? data.pagination : {}];

  let lastPage: number | null = null;
  for (const h of holders) {
    const n = Number(h.last_page ?? h.total_pages ?? h.lastPage ?? h.pages);
    if (Number.isInteger(n) && n > 0) {
      lastPage = n;
      break;
    }
  }
  if (lastPage === null) {
    for (const h of holders) {
      const total = Number(h.total ?? h.total_items);
      const size = Number(h.per_page ?? h.page_size ?? perPage);
      if (Number.isFinite(total) && total >= 0 && Number.isFinite(size) && size > 0) {
        lastPage = Math.max(1, Math.ceil(total / size));
        break;
      }
    }
  }

  // A "next" link that is present and empty means this was the last page.
  let endReached = false;
  const links = isObject(body.links) ? body.links : isObject(data.links) ? data.links : {};
  for (const [holder, key] of [[body, "next_page_url"], [data, "next_page_url"], [links, "next"], [isObject(body.meta) ? body.meta : {}, "next_page_url"]] as const) {
    if (key in holder && (holder[key] === null || holder[key] === "")) endReached = true;
  }
  return { lastPage, endReached };
}

async function fetchJson(cfg: DropbazarConfig, path: string): Promise<unknown> {
  const doFetch = cfg.fetchImpl ?? fetch;
  const url = `${cfg.baseUrl.replace(/\/+$/, "")}${path}`;
  return withRetry(
    async () => {
      const res = await doFetch(url, {
        headers: { Authorization: `Bearer ${cfg.apiKey}`, Accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        const retryAfter = Number(res.headers.get("retry-after"));
        const hint = res.status === 401 ? " (the API key is missing, wrong or was regenerated)" : res.status === 403 ? " (the key lacks catalog:read, or the DropbazarBD account is not approved yet)" : "";
        throw new HttpError(`DropbazarBD returned HTTP ${res.status} for ${path.split("?")[0]}${hint}`, res.status, retryAfter > 0 ? retryAfter * 1000 : undefined);
      }
      const body: unknown = await res.json();
      if (isObject(body) && body.success === false) {
        throw new HttpError(`DropbazarBD said success=false for ${path.split("?")[0]}: ${toText(body.message) ?? "no message"}`, 422);
      }
      return body;
    },
    { retries: 4, baseMs: cfg.retryBaseMs ?? 1500 },
  );
}

/** Read every page of /products. A failure on page 1 throws; a failure later returns what was read with complete=false. */
export async function fetchAllDropbazarProducts(cfg: DropbazarConfig): Promise<FetchResult> {
  const perPage = Math.min(100, cfg.perPage ?? 100);
  const maxPages = cfg.maxPages ?? 500;
  const delay = cfg.pageDelayMs ?? 1200;
  const byId = new Map<unknown, RawProduct>();
  let lastPage: number | null = null;
  let shape = "unknown";
  let pagesFetched = 0;
  let complete = false;
  let error: string | undefined;

  for (let page = 1; page <= maxPages; page++) {
    if (page > 1 && delay > 0) await sleep(delay);
    let body: unknown;
    try {
      body = await fetchJson(cfg, `/products?per_page=${perPage}&page=${page}`);
    } catch (e) {
      if (page === 1) throw e;
      error = e instanceof Error ? e.message : String(e);
      break;
    }
    pagesFetched++;
    const { items, shape: s } = extractDropbazarItems(body);
    if (page === 1) shape = s;
    const paging = extractDropbazarPaging(body, perPage);
    lastPage = paging.lastPage ?? lastPage;

    let added = 0;
    for (const item of items) {
      const key = item.id ?? `${page}:${byId.size}`;
      if (!byId.has(key)) added++;
      byId.set(key, item);
    }
    if (items.length === 0 || paging.endReached || (lastPage !== null && page >= lastPage)) {
      complete = true;
      break;
    }
    if (added === 0) {
      error = `Page ${page} had nothing new: the API seems to ignore the page number`;
      break;
    }
  }
  if (!complete && !error) error = `Stopped after ${maxPages} pages without reaching the last page`;
  return { products: [...byId.values()], pagesFetched, lastPage, complete, shape, error };
}

function readImages(raw: RawProduct, thumbnail: string | null): string[] {
  const out: string[] = [];
  const add = (value: unknown) => {
    const path = typeof value === "string" ? toText(value) : isObject(value) ? toText(value.url ?? value.image ?? value.path ?? value.src) : null;
    if (path && !out.includes(path)) out.push(path);
  };
  if (thumbnail) add(thumbnail);
  for (const key of ["gallery", "images", "photos", "product_images"]) {
    const list = raw[key];
    if (Array.isArray(list)) list.forEach(add);
  }
  return out;
}

function readCategories(raw: RawProduct): { id: number; name: string }[] {
  const list = Array.isArray(raw.categories) ? raw.categories : isObject(raw.category) ? [raw.category] : [];
  const out: { id: number; name: string }[] = [];
  for (const c of list) {
    if (!isObject(c)) continue;
    const id = toNumber(c.id);
    const name = toText(c.name ?? c.title);
    if (id !== null && Number.isInteger(id) && name && !out.some((x) => x.id === id)) out.push({ id, name });
  }
  return out;
}

/**
 * One DropbazarBD product -> our shape.
 * price = what we pay, suggested_price = what they recommend selling at (same roles as Mohasagor's sale_price and reselling_price).
 * An option can have its own price; our shop has one cost per product, so the highest one counts as the cost. That can only make a margin look smaller, never negative by surprise.
 */
export function normalizeDropbazarProduct(raw: RawProduct): NormalizedProduct | null {
  const id = toNumber(raw.id);
  const name = toText(raw.title ?? raw.name);
  if (id === null || !Number.isInteger(id) || !name) return null;

  const variantsRaw = Array.isArray(raw.variants) ? raw.variants.filter(isObject) : [];
  const namedVariants: NormalizedProduct["namedVariants"] = [];
  const optionPrices: number[] = [];
  for (const v of variantsRaw) {
    const vid = toNumber(v.id);
    const unit = toText(v.unit ?? v.name);
    const value = toText(v.attribute ?? v.value);
    const price = toNumber(v.price);
    if (price !== null && price > 0) optionPrices.push(price);
    if (vid === null || !unit || !value || namedVariants.some((x) => x.id === vid)) continue;
    const flag = toStockFlag(v.stock);
    namedVariants.push({ id: vid, name: unit, value, ...(flag === null ? {} : { inStock: flag }) });
  }

  const basePrice = toNumber(raw.price);
  const cost = Math.max(basePrice ?? 0, ...optionPrices);
  const productFlag = toStockFlag(raw.stock);
  const optionFlags = namedVariants.map((v) => v.inStock).filter((f): f is boolean => f !== undefined);
  // Product says in stock but every option is out: nothing can be ordered.
  const stockAvailable = productFlag === false ? false : optionFlags.length > 0 && optionFlags.every((f) => !f) ? false : productFlag;

  const thumbnail = toText(raw.thumbnail ?? raw.thumbnail_url ?? raw.image);
  const categoryCandidates = readCategories(raw);
  const first = categoryCandidates[0] ?? null;

  return {
    supplierProductId: id,
    supplierCategoryId: first?.id ?? null,
    productCode: toText(raw.product_code ?? raw.sku ?? raw.code),
    name,
    supplierSlug: toText(raw.slug),
    descriptionHtml: toText(raw.description ?? raw.details ?? raw.note),
    supplierPrice: basePrice,
    supplierDiscount: null,
    costPrice: cost > 0 ? cost : null,
    suggestedPrice: toNumber(raw.suggested_price),
    supplierStatus: null,
    stockQty: null,
    imagePaths: readImages(raw, thumbnail),
    thumbnailPath: thumbnail,
    variantIds: [],
    attributeId: null,
    categoryName: first?.name ?? null,
    namedVariants,
    statusText: null,
    stockAvailable,
    categoryCandidates,
  };
}

/** A product can list several categories (a parent and a child). Use the first one you named in the config, so naming a parent is enough; otherwise the first listed. */
export function chooseDropbazarCategory(n: NormalizedProduct, names: Record<string, string>): NormalizedProduct {
  const list = n.categoryCandidates ?? [];
  if (list.length < 2) return n;
  const named = list.find((c) => typeof names[String(c.id)] === "string" && names[String(c.id)].trim() !== "");
  const pick = named ?? list[0];
  return { ...n, supplierCategoryId: pick.id, categoryName: pick.name };
}

/** Names the feed gave for each category id: used to label categories you have not named yet (they stay hidden). */
export function feedCategoryNames(products: NormalizedProduct[]): Map<number, string> {
  const map = new Map<number, string>();
  for (const p of products) for (const c of p.categoryCandidates ?? []) if (!map.has(c.id)) map.set(c.id, c.name);
  return map;
}

/** What the shape of a value looks like, without its content: keys of objects, first element of arrays. For the dry-run summary. */
export function describeShape(value: unknown, depth = 0): unknown {
  if (Array.isArray(value)) return value.length === 0 ? "[]" : [describeShape(value[0], depth + 1)];
  if (isObject(value)) {
    if (depth >= 3) return "{…}";
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, describeShape(v, depth + 1)]));
  }
  return value === null ? "null" : typeof value;
}

/**
 * Dry-run only: ask the real API what a product detail, the category tree and the wallet look like (3 requests plus one per sample product),
 * and print shapes (never values like balances). Failures are reported as text, not thrown.
 */
export async function probeDropbazar(cfg: DropbazarConfig, sampleIds: number[]): Promise<string[]> {
  const lines: string[] = [];
  const attempt = async (label: string, path: string) => {
    try {
      const body = await fetchJson(cfg, path);
      lines.push(`${label}: ok, shape ${JSON.stringify(describeShape(isObject(body) && "data" in body ? body.data : body))}`);
    } catch (e) {
      lines.push(`${label}: FAILED ${e instanceof Error ? e.message : String(e)}`);
    }
    await sleep(cfg.pageDelayMs ?? 1200);
  };
  for (const id of sampleIds.slice(0, 2)) await attempt(`GET /products/${id}`, `/products/${id}`);
  await attempt("GET /categories", "/categories");
  await attempt("GET /wallet (needs wallet:read)", "/wallet");
  return lines;
}
