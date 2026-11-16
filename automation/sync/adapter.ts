import { envInt, optionalEnv, requireEnv } from "../lib/env";
import { chooseDropbazarCategory, fetchAllDropbazarProducts, normalizeDropbazarProduct, probeDropbazar, type DropbazarConfig } from "./dropbazar";
import { normalizeProduct, type NormalizedProduct } from "./normalize";
import { fetchAllProducts, type FetchResult, type RawProduct, type SupplierConfig } from "./supplier";

/**
 * What the sync needs to know about one supplier. Everything after fetching (prices, variants, images, database writes)
 * is shared, so adding a supplier means adding one adapter here.
 */
export interface SupplierAdapter {
  /** suppliers.id in the database (see migration 0013). */
  id: number;
  code: string;
  name: string;
  /** Base for relative image paths. */
  imageBase: string;
  /** Supplier status numbers that count as active. null = every product the feed lists is active. */
  activeStatuses: Set<number> | null;
  /** Names the categories (id -> name shown to customers). */
  categoryConfigPath: string;
  variantConfigPath: string | null;
  /** Put in front of the supplier id in new slugs, so two suppliers never collide. */
  slugTag?: string;
  /** "tiered-margin" = DropbazarBD's own rule (see pricing.ts). Left out = the shop-wide rule. */
  pricingMode?: "default" | "tiered-margin";
  /** Give look-alike products (near-identical name, same price, same category) one group key, so the shop shows them as one (see group.ts). Needs migration 0015. */
  groupSimilar?: boolean;
  fetchAll(): Promise<FetchResult>;
  normalize(raw: RawProduct): NormalizedProduct | null;
  /** When a product lists several categories: pick the one to use. */
  chooseCategory?(n: NormalizedProduct, names: Record<string, string>): NormalizedProduct;
  /** Dry run only: ask the live API for shapes the docs do not show. Returns lines for the summary. */
  probe?(sampleIds: number[]): Promise<string[]>;
}

export const SUPPLIER_CODES = ["mohasagor", "dropbazar"] as const;
export type SupplierCode = (typeof SUPPLIER_CODES)[number];

export function isSupplierCode(value: string | undefined): value is SupplierCode {
  return SUPPLIER_CODES.includes(value as SupplierCode);
}

function mohasagorAdapter(): SupplierAdapter {
  const cfg: SupplierConfig = {
    baseUrl: optionalEnv("SUPPLIER_API_BASE_URL", "https://mohasagor.com.bd/api/reseller"),
    apiKey: requireEnv("SUPPLIER_API_KEY"),
    secretKey: requireEnv("SUPPLIER_SECRET_KEY"),
  };
  const statuses = optionalEnv("SUPPLIER_ACTIVE_STATUSES")
    .split(",")
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter(Number.isFinite);
  return {
    id: 1,
    code: "mohasagor",
    name: "Mohasagor",
    imageBase: optionalEnv("SUPPLIER_IMAGE_BASE_URL") || new URL(cfg.baseUrl).origin,
    activeStatuses: statuses.length > 0 ? new Set(statuses) : null,
    categoryConfigPath: "config/categories.json",
    variantConfigPath: "config/variants.json",
    fetchAll: () => fetchAllProducts(cfg),
    normalize: normalizeProduct,
  };
}

function dropbazarAdapter(): SupplierAdapter {
  const cfg: DropbazarConfig = {
    baseUrl: optionalEnv("DROPBAZAR_API_BASE_URL", "https://www.dropbazarbd.com/api/v1"),
    apiKey: requireEnv("DROPBAZAR_API_KEY"),
    perPage: envInt("DROPBAZAR_PER_PAGE", 100),
  };
  return {
    id: 2,
    code: "dropbazar",
    name: "DropbazarBD",
    imageBase: new URL(cfg.baseUrl).origin,
    // The Mohasagor status list (SUPPLIER_ACTIVE_STATUSES) must never apply here: this feed has no status numbers, so it would mark everything discontinued.
    activeStatuses: null,
    categoryConfigPath: "config/categories.dropbazar.json",
    variantConfigPath: null,
    slugTag: "db",
    pricingMode: "tiered-margin",
    groupSimilar: true,
    fetchAll: () => fetchAllDropbazarProducts(cfg),
    normalize: normalizeDropbazarProduct,
    chooseCategory: chooseDropbazarCategory,
    probe: (ids) => probeDropbazar(cfg, ids),
  };
}

export function createAdapter(code: SupplierCode): SupplierAdapter {
  return code === "dropbazar" ? dropbazarAdapter() : mohasagorAdapter();
}
