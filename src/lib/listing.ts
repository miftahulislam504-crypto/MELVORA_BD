/** Shop / category / search URL handling. Pure functions only, so they are easy to test. */

export const PAGE_SIZE = 24;
const MAX_PAGE = 500;

export const SORTS = [
  { key: "newest", label: "Newest" },
  { key: "price-asc", label: "Price: Low to High" },
  { key: "price-desc", label: "Price: High to Low" },
] as const;

export type SortKey = (typeof SORTS)[number]["key"];
export type RawSearchParams = Record<string, string | string[] | undefined>;

export interface ListingQuery {
  page: number;
  sort: SortKey;
  /** Category slug from the URL (ignored on /category/[slug] pages). */
  category: string | null;
  q: string;
  inStock: boolean;
  minPrice: number | null;
  maxPrice: number | null;
}

const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);

/** Remove characters that have a meaning inside filter expressions or LIKE patterns. */
export function cleanSearchText(input: string | undefined): string {
  if (!input) return "";
  return input
    .replace(/[%_,()"'\\*:;<>{}[\]|^~`]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** Up to five words; every word must match the product name or code. */
export function searchTokens(q: string): string[] {
  return cleanSearchText(q)
    .split(" ")
    .filter(Boolean)
    .slice(0, 5)
    .map((t) => t.slice(0, 40));
}

function parsePrice(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? Math.floor(n) : null;
}

export function parseListingQuery(sp: RawSearchParams): ListingQuery {
  const pageNumber = Number.parseInt(first(sp.page) ?? "1", 10);
  const sortValue = first(sp.sort);
  let minPrice = parsePrice(first(sp.min));
  let maxPrice = parsePrice(first(sp.max));
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) [minPrice, maxPrice] = [maxPrice, minPrice];
  const category = (first(sp.category) ?? "").trim().toLowerCase().slice(0, 80);
  return {
    page: Number.isFinite(pageNumber) ? Math.min(MAX_PAGE, Math.max(1, pageNumber)) : 1,
    sort: SORTS.some((s) => s.key === sortValue) ? (sortValue as SortKey) : "newest",
    category: /^[a-z0-9-]+$/.test(category) ? category : null,
    q: cleanSearchText(first(sp.q)),
    inStock: first(sp.stock) === "1",
    minPrice,
    maxPrice,
  };
}

type ParamValue = string | number | boolean | null | undefined;

/** Build "/path?a=1&b=2", leaving out empty and false values. */
export function buildHref(basePath: string, params: Record<string, ParamValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === false || value === "") continue;
    search.set(key, value === true ? "1" : String(value));
  }
  const text = search.toString();
  return text ? `${basePath}?${text}` : basePath;
}

/** URL parameters for a listing state. Defaults (newest, page 1) are omitted to keep URLs short. */
export function listingParams(query: ListingQuery, options: { fixedCategory?: boolean } = {}, overrides: Record<string, ParamValue> = {}) {
  return {
    q: query.q,
    category: options.fixedCategory ? null : query.category,
    sort: query.sort === "newest" ? null : query.sort,
    stock: query.inStock,
    min: query.minPrice,
    max: query.maxPrice,
    page: query.page > 1 ? query.page : null,
    ...overrides,
  };
}

/** How many filters (not counting search text, sort or page) are active. */
export function activeFilterCount(query: ListingQuery, fixedCategory: boolean): number {
  return [!fixedCategory && query.category, query.inStock, query.minPrice !== null, query.maxPrice !== null].filter(Boolean).length;
}

/** The `offset` of the endless product list: a whole number from 0 up to `max`, or null when it is missing or not valid. */
export function parseOffset(value: string | null | undefined, max = 10_000): number | null {
  if (!value || !/^\d{1,6}$/.test(value)) return null;
  const n = Number(value);
  return n <= max ? n : null;
}
