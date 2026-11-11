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
    supplierCategoryId: toNumber(raw.category_id),
    productCode: toText(raw.product_code),
    name,
    supplierSlug: toText(raw.slug),
    descriptionHtml: toText(raw.details),
    supplierPrice: toNumber(raw.price),
    supplierDiscount: toNumber(raw.discount),
    costPrice: toNumber(raw.sale_price),
    suggestedPrice: toNumber(raw.reselling_price),
    supplierStatus: toNumber(raw.status),
    stockQty,
    imagePaths: readImagePaths(raw.product_image),
    thumbnailPath: toText(raw.thumbnail_img),
    variantIds: readVariantIds(raw.product_variant),
    attributeId: readAttributeId(raw.product_attribute),
  };
}
