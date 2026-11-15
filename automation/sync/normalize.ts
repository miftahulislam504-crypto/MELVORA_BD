import type { RawProduct } from "./supplier";

export interface NormalizedProduct {
  supplierProductId: number;
  supplierCategoryId: number | null;
  productCode: string | null;
  name: string;
  supplierSlug: string | null;
  descriptionHtml: string | null;
  supplierPrice: number | null;
  supplierDiscount: number | null;
  costPrice: number | null;
  suggestedPrice: number | null;
  supplierStatus: number | null;
  stockQty: number | null;
  imagePaths: string[];
  thumbnailPath: string | null;
  variantIds: number[];
  attributeId: number | null;
  /** The live feed sends the category as a name (no id). */
  categoryName: string | null;
  /** Variants that already carry their own attribute and value, such as Color / White. */
  namedVariants: { id: number; name: string; value: string; /** Only when the feed says so (DropbazarBD does). Unknown = in stock. */ inStock?: boolean }[];
  /** Every category the feed lists for the product, when it lists more than one. The first one named in the config wins (see dropbazar.ts). */
  categoryCandidates?: { id: number; name: string }[];
  /** Raw text status such as \"active\", when the feed does not send a number. */
  statusText: string | null;
  /** From stock_status when the feed sends one. null = unknown, fall back to the stock quantity. */
  stockAvailable: boolean | null;
}

const STOCK_KEYS = ["stock", "stock_quantity", "quantity", "qty", "available_quantity"];

export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

const toText = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s.length > 0 ? s : null;
};

function readImagePaths(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const paths: string[] = [];
  for (const entry of value) {
    const path =
      typeof entry === "string"
        ? entry
        : entry && typeof entry === "object"
          ? toText((entry as Record<string, unknown>).product_image ?? (entry as Record<string, unknown>).image ?? (entry as Record<string, unknown>).path)
          : null;
    if (path && !paths.includes(path)) paths.push(path);
  }
  return paths;
}

const IN_STOCK_WORDS = new Set(["available", "in stock", "in_stock", "instock"]);
const OUT_OF_STOCK_WORDS = new Set(["out of stock", "out_of_stock", "outofstock", "unavailable", "stock out", "stockout", "sold out"]);

function readStockAvailable(value: unknown): boolean | null {
  const t = toText(value)?.toLowerCase();
  if (!t) return null;
  if (IN_STOCK_WORDS.has(t)) return true;
  if (OUT_OF_STOCK_WORDS.has(t)) return false;
  return null;
}

function readNamedVariants(value: unknown): { id: number; name: string; value: string }[] {
  if (!Array.isArray(value)) return [];
  const out: { id: number; name: string; value: string }[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const id = toNumber(e.id);
    const name = toText(e.attribute);
    const val = toText(e.variant);
    if (id !== null && name && val && !out.some((v) => v.id === id)) out.push({ id, name, value: val });
  }
  return out;
}

/** Stable positive id from a category name, so a category keeps its id between syncs. */
export function categoryIdFromName(name: string): number {
  let h = 0x811c9dc5;
  for (const ch of name.trim().toLowerCase()) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h % 2_000_000_000) + 1;
}

function readVariantIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const ids: number[] = [];
  for (const entry of value) {
    const id = toNumber(entry && typeof entry === "object" ? (entry as Record<string, unknown>).variant_id : entry);
    if (id !== null && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function readAttributeId(value: unknown): number | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first && typeof first === "object" ? toNumber((first as Record<string, unknown>).attribute_id) : null;
}

/** Turn one supplier record into a clean, typed product. Returns null when it has no usable id or name. */
export function normalizeProduct(raw: RawProduct): NormalizedProduct | null {
  const id = toNumber(raw.id);
  const name = toText(raw.name);
  if (id === null || !Number.isInteger(id) || !name) return null;

  const statusRaw = toNumber(raw.status);
  const statusText = statusRaw === null ? toText(raw.status) : null;
  const categoryName = toText(typeof raw.category === "object" && raw.category !== null ? (raw.category as Record<string, unknown>).name : raw.category);
  const stockAvailable = readStockAvailable(raw.stock_status);

  let stockQty: number | null = null;
  for (const key of STOCK_KEYS) {
    const n = toNumber(raw[key]);
    if (n !== null) {
      stockQty = n;
      break;
    }
  }

  return {
    supplierProductId: id,
    supplierCategoryId: toNumber(raw.category_id) ?? (categoryName ? categoryIdFromName(categoryName) : null),
    productCode: toText(raw.product_code),
    name,
    supplierSlug: toText(raw.slug),
    descriptionHtml: toText(raw.details),
    supplierPrice: toNumber(raw.price),
    supplierDiscount: toNumber(raw.discount),
    costPrice: toNumber(raw.sale_price),
    // The live feed has no reselling_price: its `price` is the supplier's listed price, used as the base price.
    suggestedPrice: toNumber(raw.reselling_price) ?? toNumber(raw.price),
    supplierStatus: statusRaw,
    stockQty,
    imagePaths: readImagePaths(raw.product_images ?? raw.product_image),
    thumbnailPath: toText(raw.thumbnail_img),
    variantIds: readVariantIds(raw.product_variant),
    attributeId: readAttributeId(raw.product_attribute),
    categoryName,
    namedVariants: readNamedVariants(raw.product_variants),
    statusText,
    stockAvailable,
  };
}
