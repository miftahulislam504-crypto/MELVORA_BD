/** Cart data and rules. Pure functions only, so the same code is tested here and used in the browser and in the API. */

export const MAX_LINE_QUANTITY = 10;
export const MAX_CART_LINES = 20;
const MAX_VARIANT_GROUPS = 6;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** What the browser stores. Prices and names are never stored: they are read fresh from the database. */
export interface CartLine {
  /** product id + chosen option ids, so the same product in two sizes is two lines. */
  key: string;
  productId: string;
  variantIds: number[];
  quantity: number;
}

export function lineKey(productId: string, variantIds: number[]): string {
  return `${productId.toLowerCase()}:${[...variantIds].sort((a, b) => a - b).join(",")}`;
}

/** Positive whole numbers, no repeats, sorted. Returns null for anything else. */
export function normalizeVariantIds(value: unknown): number[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_VARIANT_GROUPS) return null;
  const ids: number[] = [];
  for (const entry of value) {
    if (typeof entry !== "number" || !Number.isSafeInteger(entry) || entry <= 0) return null;
    if (!ids.includes(entry)) ids.push(entry);
  }
  return ids.sort((a, b) => a - b);
}

const validQuantity = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_LINE_QUANTITY;

function parseLine(raw: unknown): CartLine | null {
  if (typeof raw !== "object" || raw === null) return null;
  const item = raw as Record<string, unknown>;
  if (!isUuid(item.productId) || !validQuantity(item.quantity)) return null;
  const variantIds = normalizeVariantIds(item.variantIds);
  if (variantIds === null) return null;
  const productId = item.productId.toLowerCase();
  return { key: lineKey(productId, variantIds), productId, variantIds, quantity: item.quantity };
}

/** Merge lines that point at the same product and options, keeping the quantity within the limit. */
function mergeLines(lines: CartLine[]): CartLine[] {
  const merged = new Map<string, CartLine>();
  for (const line of lines) {
    const existing = merged.get(line.key);
    if (existing) existing.quantity = Math.min(MAX_LINE_QUANTITY, existing.quantity + line.quantity);
    else merged.set(line.key, { ...line });
  }
  return [...merged.values()];
}

/** Strict: for request bodies. Returns null when anything is wrong, so a bad request is rejected as a whole. */
export function parseCartItems(raw: unknown): CartLine[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_CART_LINES) return null;
  const lines: CartLine[] = [];
  for (const entry of raw) {
    const line = parseLine(entry);
    if (!line) return null;
    lines.push(line);
  }
  const merged = mergeLines(lines);
  return merged.length <= MAX_CART_LINES ? merged : null;
}

/** Lenient: for what is in the browser's storage. Drops anything broken instead of failing. */
export function parseStoredCart(raw: string | null): CartLine[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const lines: CartLine[] = [];
    for (const entry of data.slice(0, MAX_CART_LINES * 2)) {
      const line = parseLine(entry);
      if (line) lines.push(line);
    }
    return mergeLines(lines).slice(0, MAX_CART_LINES);
  } catch {
    return [];
  }
}

export const serializeCart = (lines: CartLine[]): string => JSON.stringify(lines.map(({ productId, variantIds, quantity }) => ({ productId, variantIds, quantity })));

export type AddOutcome = "added" | "increased" | "capped" | "full";

export function addLine(lines: CartLine[], item: { productId: string; variantIds: number[]; quantity: number }): { lines: CartLine[]; outcome: AddOutcome } {
  const parsed = parseLine(item);
  if (!parsed) return { lines, outcome: "full" };
  const index = lines.findIndex((l) => l.key === parsed.key);
  if (index >= 0) {
    const wanted = lines[index].quantity + parsed.quantity;
    const quantity = Math.min(MAX_LINE_QUANTITY, wanted);
    const next = lines.map((l, i) => (i === index ? { ...l, quantity } : l));
    return { lines: next, outcome: quantity === wanted ? "increased" : "capped" };
  }
  if (lines.length >= MAX_CART_LINES) return { lines, outcome: "full" };
  return { lines: [...lines, parsed], outcome: "added" };
}

/** A quantity below 1 removes the line; above the limit is held at the limit. */
export function setQuantity(lines: CartLine[], key: string, quantity: number): CartLine[] {
  if (!Number.isFinite(quantity) || quantity < 1) return removeLine(lines, key);
  const clamped = Math.min(MAX_LINE_QUANTITY, Math.floor(quantity));
  return lines.map((l) => (l.key === key ? { ...l, quantity: clamped } : l));
}

export const removeLine = (lines: CartLine[], key: string): CartLine[] => lines.filter((l) => l.key !== key);

export const cartCount = (lines: CartLine[]): number => lines.reduce((sum, l) => sum + l.quantity, 0);
