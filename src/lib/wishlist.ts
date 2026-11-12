import { isUuid } from "./cart";

/** The wishlist is only a list of product ids kept in the browser. Names and prices are read fresh from the database. */

export const MAX_WISHLIST = 60;

/** The stored text to a clean list: only real ids, no repeats, newest first, at most MAX_WISHLIST. Anything else gives an empty list. */
export function parseWishlist(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return normalizeIds(Array.isArray(value) ? value : []);
  } catch {
    return [];
  }
}

export function normalizeIds(values: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (!isUuid(v)) continue;
    const id = v.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_WISHLIST) break;
  }
  return out;
}

export const serializeWishlist = (ids: string[]): string => JSON.stringify(normalizeIds(ids));

/** Adds the id at the front, or removes it when it is already there. */
export function toggleId(ids: string[], id: string): string[] {
  const key = id.toLowerCase();
  if (!isUuid(key)) return ids;
  return ids.includes(key) ? ids.filter((x) => x !== key) : normalizeIds([key, ...ids]);
}
