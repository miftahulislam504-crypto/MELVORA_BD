import { envBool, envInt, optionalEnv, requireEnv } from "../lib/env";
import {
  DropbazarClient,
  dropbazarDiagnostics,
  fetchDropbazarDetail,
  fetchDropbazarProducts,
  formatSince,
  mergeDetail,
  normalizeDropbazarProduct,
  withUpdatedAt,
  type DropbazarConfig,
} from "./dropbazar";
import { normalizeProduct, type NormalizedProduct } from "./normalize";
import { fetchAllProducts, type FetchResult, type RawProduct, type SupplierConfig } from "./supplier";

/** Extra per-product requests (gallery, description) for suppliers whose list rows are thin. */
export interface DetailSupport {
  fetch(id: number): Promise<RawProduct | null>;
  merge(list: RawProduct, detail: RawProduct): RawProduct;
  /** Hash used to spot changes from the list row alone; may mix in the supplier's own updated_at. */
  listHash(hash: string, raw: RawProduct): string;
  /** How many NEW products get a detail request in one run. Changed existing products always do. */
  newBudget: number;
}

/** Every supplier plugs into the shared sync (prepare, diff, write, images) through this one shape. */
export interface SupplierAdapter {
  slug: string;
  /** Relative image paths are resolved against this. */
  imageBase: string;
  /** Supplier status numbers that count as active. null = every status is active. */
  activeStatuses: Set<number> | null;
  /** Config files (category names, variant labels) for this supplier. */
  categoryConfig: string;
  variantConfig: string | null;
  /** True when a quick run may ask only for what changed since the last good run. */
  incremental: boolean;
  /** false = products found for the first time are created hidden, until you switch them on. */
  newProductsVisible: boolean;
  fetchProducts(opts: { updatedSince: string | null }): Promise<FetchResult>;
  normalize(raw: RawProduct): NormalizedProduct | null;
  detail: DetailSupport | null;
  /** Extra facts about the real response, shown in the dry run. */
  diagnostics?(raws: RawProduct[]): Record<string, unknown>;
}

export const SYNCABLE_SUPPLIERS: string[] = ["mohasagor", "dropbazar"];

function mohasagorAdapter(): SupplierAdapter {
  const cfg: SupplierConfig = {
    baseUrl: optionalEnv("SUPPLIER_API_BASE_URL", "https://mohasagor.com.bd/api/reseller"),
    apiKey: requireEnv("SUPPLIER_API_KEY"),
    secretKey: requireEnv("SUPPLIER_SECRET_KEY"),
  };
  const statusList = optionalEnv("SUPPLIER_ACTIVE_STATUSES")
    .split(",")
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter(Number.isFinite);
  return {
    slug: "mohasagor",
    imageBase: optionalEnv("SUPPLIER_IMAGE_BASE_URL") || new URL(cfg.baseUrl).origin,
    activeStatuses: statusList.length > 0 ? new Set(statusList) : null,
    categoryConfig: "config/categories.json",
    variantConfig: "config/variants.json",
    incremental: false,
    newProductsVisible: true,
    fetchProducts: () => fetchAllProducts(cfg),
    normalize: normalizeProduct,
    detail: null,
  };
}

export function dropbazarConfigFromEnv(): DropbazarConfig {
  return {
    baseUrl: optionalEnv("DROPBAZAR_API_BASE_URL", "https://www.dropbazarbd.com/api/v1"),
    token: requireEnv("DROPBAZAR_API_TOKEN"),
    perPage: 100,
    minGapMs: envInt("DROPBAZAR_REQUEST_GAP_MS", 1100),
  };
}

function dropbazarAdapter(): SupplierAdapter {
  const cfg = dropbazarConfigFromEnv();
  const client = new DropbazarClient(cfg);
  return {
    slug: "dropbazar",
    imageBase: optionalEnv("DROPBAZAR_IMAGE_BASE_URL") || new URL(cfg.baseUrl).origin,
    activeStatuses: null,
    categoryConfig: "config/dropbazar-categories.json",
    variantConfig: null, // Dropbazar variants arrive with their own names (Size / 38)
    incremental: true,
    newProductsVisible: envBool("DROPBAZAR_NEW_VISIBLE", false),
    fetchProducts: ({ updatedSince }) => fetchDropbazarProducts(client, cfg, { updatedSince }),
    normalize: normalizeDropbazarProduct,
    detail: envBool("DROPBAZAR_FETCH_DETAIL", true)
      ? { fetch: (id) => fetchDropbazarDetail(client, id), merge: mergeDetail, listHash: withUpdatedAt, newBudget: envInt("DROPBAZAR_DETAIL_BUDGET", 1200) }
      : null,
    diagnostics: dropbazarDiagnostics,
  };
}

/** Reads the supplier's settings from the environment. Throws a clear message when a required one is missing. */
export function createAdapter(slug: string): SupplierAdapter {
  if (slug === "mohasagor") return mohasagorAdapter();
  if (slug === "dropbazar") return dropbazarAdapter();
  throw new Error(`Supplier "${slug}" cannot be synced yet. Available: ${SYNCABLE_SUPPLIERS.join(", ")}.`);
}

export { formatSince };
