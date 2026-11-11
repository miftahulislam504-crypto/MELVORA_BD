import { HttpError, withRetry } from "../lib/retry";

export type RawProduct = Record<string, unknown>;

export interface SupplierConfig {
  baseUrl: string; // e.g. https://mohasagor.com.bd/api/reseller
  apiKey: string;
  secretKey: string;
  fetchImpl?: typeof fetch;
  retryBaseMs?: number;
  maxPages?: number;
}

export interface FetchResult {
  products: RawProduct[];
  pagesFetched: number;
  lastPage: number | null;
  /** True only when every page was read to the end. Hiding missing products is allowed only then. */
  complete: boolean;
  shape: string;
  error?: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The docs show `products` as an array; a Laravel paginator would nest it under `products.data`. Handle both. */
export function extractProducts(body: unknown): { items: RawProduct[]; shape: string } {
  if (!isObject(body)) return { items: [], shape: "unknown" };
  const products = body.products;
  if (Array.isArray(products)) return { items: products.filter(isObject), shape: "products[]" };
  if (isObject(products) && Array.isArray(products.data)) return { items: products.data.filter(isObject), shape: "products.data[]" };
  if (Array.isArray(body.data)) return { items: body.data.filter(isObject), shape: "data[]" };
  return { items: [], shape: "unknown" };
}

/** The docs say to compare `page` with `last_page` but do not say where it lives, so look in the usual places. */
export function extractLastPage(body: unknown): number | null {
  if (!isObject(body)) return null;
  const candidates = [
    body.last_page,
    isObject(body.meta) ? body.meta.last_page : undefined,
    isObject(body.pagination) ? body.pagination.last_page : undefined,
    isObject(body.products) ? body.products.last_page : undefined,
  ];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isInteger(n) && n > 0) return n;
  }
  return null;
}

async function fetchPage(cfg: SupplierConfig, page: number): Promise<unknown> {
  const doFetch = cfg.fetchImpl ?? fetch;
  const url = `${cfg.baseUrl.replace(/\/+$/, "")}/product?page=${page}`;
  return withRetry(
    async () => {
      const res = await doFetch(url, {
        headers: { "api-key": cfg.apiKey, "secret-key": cfg.secretKey, Accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        const retryAfter = Number(res.headers.get("retry-after"));
        throw new HttpError(`Supplier returned HTTP ${res.status} for page ${page}`, res.status, retryAfter > 0 ? retryAfter * 1000 : undefined);
      }
      const body: unknown = await res.json();
      if (isObject(body) && body.status !== undefined && Number(body.status) !== 200) {
        throw new HttpError(`Supplier reported status ${String(body.status)} for page ${page}`, Number(body.status) || 500);
      }
      return body;
    },
    { retries: 4, baseMs: cfg.retryBaseMs ?? 1000 },
  );
}

/** Read every page. A failure on page 1 throws; a failure later returns what was read with complete=false. */
export async function fetchAllProducts(cfg: SupplierConfig): Promise<FetchResult> {
  const byId = new Map<unknown, RawProduct>();
  const maxPages = cfg.maxPages ?? 500;
  let lastPage: number | null = null;
  let shape = "unknown";
  let pagesFetched = 0;
  let complete = false;
  let error: string | undefined;

  for (let page = 1; page <= maxPages; page++) {
    let body: unknown;
    try {
      body = await fetchPage(cfg, page);
    } catch (e) {
      if (page === 1) throw e;
      error = e instanceof Error ? e.message : String(e);
      break;
    }
    pagesFetched++;
    const { items, shape: s } = extractProducts(body);
    if (page === 1) shape = s;
    lastPage = extractLastPage(body) ?? lastPage;
    for (const item of items) byId.set(item.id ?? `${page}:${byId.size}`, item);
    if (items.length === 0 || (lastPage !== null && page >= lastPage)) {
      complete = true;
      break;
    }
  }
  if (!complete && !error) error = `Stopped after ${maxPages} pages without reaching the last page`;
  return { products: [...byId.values()], pagesFetched, lastPage, complete, shape, error };
}
