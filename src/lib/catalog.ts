import "server-only";
import { cache } from "react";
import { getPublicClient } from "./supabase";
import { PAGE_SIZE, searchTokens, type SortKey } from "./listing";

/**
 * Storefront data access. Reads only the public views (public_products, public_product_images,
 * public_product_variants, public_category_counts) and the visible categories, using the anon key.
 * Every function returns an empty result instead of throwing, so a missing or slow database
 * shows a friendly empty page rather than a crash.
 */

export interface Category {
  id: number;
  name: string;
  slug: string;
  image_url: string | null;
  sort_order: number;
  /** null when the count view is not installed yet (migration 0003). */
  productCount: number | null;
}

export interface ProductSummary {
  id: string;
  category_id: number | null;
  name: string;
  slug: string;
  selling_price: number | null;
  compare_at_price: number | null;
  thumbnail_url: string | null;
  in_stock: boolean;
  is_featured: boolean;
  created_at: string;
}

export interface ProductDetail extends ProductSummary {
  product_code: string | null;
  description_html: string | null;
  updated_at: string;
}

export interface ProductImage {
  id: number;
  url: string;
  thumb_url: string | null;
  sort_order: number;
}

export interface ProductVariant {
  id: number;
  option_name: string | null;
  option_value: string | null;
  in_stock: boolean;
}

export interface ListingFilters {
  page: number;
  sort: SortKey;
  categoryId: number | null;
  q: string;
  inStock: boolean;
  minPrice: number | null;
  maxPrice: number | null;
}

export interface ListingResult {
  items: ProductSummary[];
  total: number;
  failed: boolean;
  /** The requested page is past the last page. */
  outOfRange: boolean;
}

const SUMMARY_COLS: string = "id, category_id, name, slug, selling_price, compare_at_price, thumbnail_url, in_stock, is_featured, created_at";
const DETAIL_COLS: string = `${SUMMARY_COLS}, product_code, description_html, updated_at`;

const configured = () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

function report(scope: string, error: unknown) {
  const message = error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : String(error);
  console.error(`[catalog] ${scope}: ${message}`);
}

const asProducts = (data: unknown) => (Array.isArray(data) ? (data as unknown as ProductSummary[]) : []);

/** Visible categories that have at least one visible product. Cached for the duration of one request. */
export const getCategories = cache(async (): Promise<Category[]> => {
  if (!configured()) return [];
  try {
    const db = getPublicClient();
    const [cats, counts] = await Promise.all([
      db.from("categories").select("id, name, slug, image_url, sort_order").order("sort_order").order("name"),
      db.from("public_category_counts").select("category_id, product_count"),
    ]);
    if (cats.error) {
      report("categories", cats.error);
      return [];
    }
    const rows = (cats.data ?? []) as unknown as Omit<Category, "productCount">[];
    if (counts.error || !counts.data) {
      // Count view missing (migration 0003 not run yet): show every visible category.
      return rows.map((c) => ({ ...c, productCount: null }));
    }
    const countById = new Map((counts.data as unknown as { category_id: number; product_count: number }[]).map((r) => [r.category_id, r.product_count]));
    return rows.map((c) => ({ ...c, productCount: countById.get(c.id) ?? 0 })).filter((c) => c.productCount > 0);
  } catch (error) {
    report("categories", error);
    return [];
  }
});

export async function listProducts(f: ListingFilters): Promise<ListingResult> {
  const empty: ListingResult = { items: [], total: 0, failed: false, outOfRange: false };
  if (!configured()) return empty;
  try {
    const db = getPublicClient();
    let query = db.from("public_products").select(SUMMARY_COLS, { count: "exact" });
    if (f.categoryId !== null) query = query.eq("category_id", f.categoryId);
    if (f.inStock) query = query.eq("in_stock", true);
    if (f.minPrice !== null) query = query.gte("selling_price", f.minPrice);
    if (f.maxPrice !== null) query = query.lte("selling_price", f.maxPrice);
    for (const token of searchTokens(f.q)) {
      query = query.or(`name.ilike.*${token}*,product_code.ilike.*${token}*`);
    }
    // In-stock products always come first, then the chosen order, then id so pages never overlap.
    query = query.order("in_stock", { ascending: false });
    if (f.sort === "price-asc") query = query.order("selling_price", { ascending: true, nullsFirst: false });
    else if (f.sort === "price-desc") query = query.order("selling_price", { ascending: false, nullsFirst: false });
    else query = query.order("created_at", { ascending: false });
    query = query.order("id");

    const from = (f.page - 1) * PAGE_SIZE;
    const { data, count, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) {
      if (error.code === "PGRST103") return { ...empty, outOfRange: true };
      report("listProducts", error);
      return { ...empty, failed: true };
    }
    return { items: asProducts(data), total: count ?? 0, failed: false, outOfRange: false };
  } catch (error) {
    report("listProducts", error);
    return { ...empty, failed: true };
  }
}

/** Featured picks and the newest products for the home page. `failed` is true when the database could not be read. */
export const getHomeProducts = cache(async (): Promise<{ featured: ProductSummary[]; newest: ProductSummary[]; failed: boolean }> => {
  if (!configured()) return { featured: [], newest: [], failed: false };
  try {
    const db = getPublicClient();
    const [featured, newest] = await Promise.all([
      db.from("public_products").select(SUMMARY_COLS).eq("is_featured", true).order("in_stock", { ascending: false }).order("created_at", { ascending: false }).limit(8),
      db.from("public_products").select(SUMMARY_COLS).order("in_stock", { ascending: false }).order("created_at", { ascending: false }).limit(12),
    ]);
    if (featured.error) report("featured", featured.error);
    if (newest.error) report("newest", newest.error);
    return { featured: asProducts(featured.data), newest: asProducts(newest.data), failed: Boolean(featured.error || newest.error) };
  } catch (error) {
    report("home", error);
    return { featured: [], newest: [], failed: true };
  }
});

export const getProductBySlug = cache(async (slug: string): Promise<ProductDetail | null> => {
  if (!configured() || !/^[a-z0-9-]+$/.test(slug)) return null;
  try {
    const { data, error } = await getPublicClient().from("public_products").select(DETAIL_COLS).eq("slug", slug).maybeSingle();
    if (error) {
      report("product", error);
      return null;
    }
    return (data as unknown as ProductDetail | null) ?? null;
  } catch (error) {
    report("product", error);
    return null;
  }
});

/** Gallery images for one product. Cached per request so metadata and page share one query. */
export const getProductImages = cache(async (productId: string): Promise<ProductImage[]> => {
  if (!configured()) return [];
  try {
    const { data, error } = await getPublicClient()
      .from("public_product_images")
      .select("id, url, thumb_url, sort_order")
      .eq("product_id", productId)
      .order("sort_order")
      .order("id");
    if (error) {
      report("images", error);
      return [];
    }
    return (data ?? []) as unknown as ProductImage[];
  } catch (error) {
    report("images", error);
    return [];
  }
});

export interface ProductExtras {
  variants: ProductVariant[];
  related: ProductSummary[];
}

/** Variants and related products for the product page. */
export async function getProductExtras(product: ProductDetail): Promise<ProductExtras> {
  const extras: ProductExtras = { variants: [], related: [] };
  if (!configured()) return extras;
  try {
    const db = getPublicClient();
    let relatedQuery = db.from("public_products").select(SUMMARY_COLS).neq("id", product.id);
    if (product.category_id !== null) relatedQuery = relatedQuery.eq("category_id", product.category_id);
    const [variants, related] = await Promise.all([
      db.from("public_product_variants").select("id, option_name, option_value, in_stock").eq("product_id", product.id).order("id"),
      relatedQuery.order("in_stock", { ascending: false }).order("created_at", { ascending: false }).limit(8),
    ]);
    if (variants.error) report("variants", variants.error);
    if (related.error) report("related", related.error);
    extras.variants = (variants.data ?? []) as unknown as ProductVariant[];
    extras.related = asProducts(related.data);
  } catch (error) {
    report("extras", error);
  }
  return extras;
}

/** Slugs and update times for the sitemap, read in pages of 1000 (the database's default row limit). */
export async function getSitemapProducts(max = 20_000): Promise<{ slug: string; updated_at: string }[]> {
  if (!configured()) return [];
  const out: { slug: string; updated_at: string }[] = [];
  try {
    const db = getPublicClient();
    for (let from = 0; from < max; from += 1000) {
      const { data, error } = await db.from("public_products").select("slug, updated_at").order("id").range(from, from + 999);
      if (error) {
        report("sitemap", error);
        break;
      }
      const rows = (data ?? []) as unknown as { slug: string; updated_at: string }[];
      out.push(...rows);
      if (rows.length < 1000) break;
    }
  } catch (error) {
    report("sitemap", error);
  }
  return out;
}
