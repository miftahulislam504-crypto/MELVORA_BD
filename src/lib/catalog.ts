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
  /**
   * Only present when migration 0011 (homepage) has been run. Rating is shown only when both numbers are set by an admin.
   */
  rating_avg?: number | null;
  rating_count?: number | null;
  is_flash_deal?: boolean;
  is_best_seller?: boolean;
  discount_percent?: number | null;
  /**
   * Only present when migration 0015 (look-alike groups) has been run. More than 1 = this card stands for a group of look-alike
   * products (designs, colours, models) and the product page lets the customer pick one.
   */
  group_size?: number | null;
}

export interface ProductDetail extends ProductSummary {
  product_code: string | null;
  description_html: string | null;
  updated_at: string;
  /**
   * The shop's own text for this product (Phase 10, migration 0012). Null or missing until the content job has written it;
   * `name` is already the AI title when there is one, because the public view does that.
   */
  seo_meta_description?: string | null;
  seo_description_en?: string | null;
  seo_description_bn?: string | null;
  /** Migration 0015: products with the same key are look-alikes (see getGroupSiblings). */
  group_key?: string | null;
}

export interface GroupSibling {
  id: string;
  slug: string;
  name: string;
  thumbnail_url: string | null;
  in_stock: boolean;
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
/** Detail plus the shop's own text. A database without migration 0012 does not have these, so the page asks again with DETAIL_COLS. */
const DETAIL_SEO_COLS: string = `${DETAIL_COLS}, seo_meta_description, seo_description_en, seo_description_bn`;
/** Card columns: the summary plus what migration 0011 adds (rating, flash deal, best seller, discount). */
const CARD_COLS: string = `${SUMMARY_COLS}, rating_avg, rating_count, is_flash_deal, is_best_seller, discount_percent`;
/** Card columns plus the look-alike group size (migration 0015). */
const CARD_GROUP_COLS: string = `${CARD_COLS}, group_size`;
/** Detail plus the group key, so the product page can list the other designs (migration 0015). */
const DETAIL_GROUP_COLS: string = `${DETAIL_SEO_COLS}, group_key`;
/** Most designs the product page lists for one group. */
const MAX_SIBLINGS = 40;

type Failure = { code?: string; message: string } | null;
const isMissingColumn = (error: Failure): boolean => Boolean(error && (error.code === "42703" || /column .* does not exist/i.test(error.message)));

/**
 * Runs a product query with the card columns. `heads` is true when the database has migration 0015 (look-alike groups): the query
 * should then list only the head of each group (`is_group_head = true`), so look-alikes show as one card.
 * An older database is asked again with fewer columns (first without the group column, then without the 0011 columns),
 * so it keeps working exactly as before.
 */
async function withCardColumns<R extends { error: Failure }>(run: (columns: string, heads: boolean) => PromiseLike<R>): Promise<R> {
  const grouped = await run(CARD_GROUP_COLS, true);
  if (!isMissingColumn(grouped.error)) return grouped;
  const card = await run(CARD_COLS, false);
  return isMissingColumn(card.error) ? run(SUMMARY_COLS, false) : card;
}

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
    const from = (f.page - 1) * PAGE_SIZE;
    const { data, count, error } = await withCardColumns((columns, heads) => {
      let query = db.from("public_products").select(columns, { count: "exact" });
      if (heads) query = query.eq("is_group_head", true);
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
      return query.order("id").range(from, from + PAGE_SIZE - 1);
    });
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
    const db = getPublicClient();
    // Newest database first; an older one (without migration 0015, then without 0012) is asked again with fewer columns.
    let { data, error } = await db.from("public_products").select(DETAIL_GROUP_COLS).eq("slug", slug).maybeSingle();
    if (isMissingColumn(error)) ({ data, error } = await db.from("public_products").select(DETAIL_SEO_COLS).eq("slug", slug).maybeSingle());
    if (isMissingColumn(error)) ({ data, error } = await db.from("public_products").select(DETAIL_COLS).eq("slug", slug).maybeSingle());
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
  /** The other designs of this product's look-alike group (this product included), oldest first. Empty when it is not in a group. */
  siblings: GroupSibling[];
}

/** The look-alike group of a product: the same product in other designs, colours or models. Empty when it has no group or the database is older than 0015. */
export async function getGroupSiblings(product: ProductDetail): Promise<GroupSibling[]> {
  if (!configured() || !product.group_key) return [];
  try {
    const { data, error } = await getPublicClient()
      .from("public_products")
      .select("id, slug, name, thumbnail_url, in_stock")
      .eq("group_key", product.group_key)
      .order("created_at", { ascending: true })
      .order("id")
      .limit(MAX_SIBLINGS);
    if (error) {
      if (!isMissingColumn(error)) report("siblings", error);
      return [];
    }
    const rows = (data ?? []) as unknown as GroupSibling[];
    // A group of one is no group (the others may be hidden or sold out of the shop).
    return rows.length > 1 ? rows : [];
  } catch (error) {
    report("siblings", error);
    return [];
  }
}

/** Variants and related products for the product page. */
export async function getProductExtras(product: ProductDetail): Promise<ProductExtras> {
  const extras: ProductExtras = { variants: [], related: [], siblings: [] };
  if (!configured()) return extras;
  try {
    const db = getPublicClient();
    const [variants, related, siblings] = await Promise.all([
      db.from("public_product_variants").select("id, option_name, option_value, in_stock").eq("product_id", product.id).order("id"),
      withCardColumns((columns, heads) => {
        let relatedQuery = db.from("public_products").select(columns).neq("id", product.id);
        if (heads) relatedQuery = relatedQuery.eq("is_group_head", true);
        if (product.category_id !== null) relatedQuery = relatedQuery.eq("category_id", product.category_id);
        return relatedQuery.order("in_stock", { ascending: false }).order("created_at", { ascending: false }).limit(8);
      }),
      getGroupSiblings(product),
    ]);
    if (variants.error) report("variants", variants.error);
    if (related.error) report("related", related.error);
    extras.variants = (variants.data ?? []) as unknown as ProductVariant[];
    extras.related = asProducts(related.data);
    extras.siblings = siblings;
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

export interface HomeShelves {
  /** Featured products (Admin > Products > Feature). */
  trending: ProductSummary[];
  newest: ProductSummary[];
  /** Products an admin switched on for flash deals. */
  flash: ProductSummary[];
  /** Products an admin pinned as best sellers first, then the most ordered in the last 90 days. */
  best: ProductSummary[];
  /** The next products after the new arrivals, for the "All products" section. */
  more: ProductSummary[];
  failed: boolean;
}

const SHELF = 10;
const MORE = 12;
/** How many products the home page shows before the endless list starts, and how many each load adds. */
export const HOME_SHELF_SIZE = SHELF;
export const HOME_MORE_SIZE = MORE;

/** Every product shelf of the home page, read in one go. A shelf that cannot be read is simply empty. */
export const getHomeShelves = cache(async (): Promise<HomeShelves> => {
  const empty: HomeShelves = { trending: [], newest: [], flash: [], best: [], more: [], failed: false };
  if (!configured()) return empty;
  try {
    const db = getPublicClient();
    const [trending, newest, more, flash, pinned, sold] = await Promise.all([
      withCardColumns((c, heads) => {
        let q = db.from("public_products").select(c).eq("is_featured", true);
        if (heads) q = q.eq("is_group_head", true);
        return q.order("in_stock", { ascending: false }).order("created_at", { ascending: false }).limit(SHELF);
      }),
      withCardColumns((c, heads) => {
        let q = db.from("public_products").select(c);
        if (heads) q = q.eq("is_group_head", true);
        return q.order("in_stock", { ascending: false }).order("created_at", { ascending: false }).order("id").range(0, SHELF - 1);
      }),
      withCardColumns((c, heads) => {
        let q = db.from("public_products").select(c);
        if (heads) q = q.eq("is_group_head", true);
        return q.order("in_stock", { ascending: false }).order("created_at", { ascending: false }).order("id").range(SHELF, SHELF + MORE - 1);
      }),
      db.from("public_products").select(CARD_COLS).eq("is_flash_deal", true).order("in_stock", { ascending: false }).order("created_at", { ascending: false }).limit(SHELF),
      db.from("public_products").select(CARD_COLS).eq("is_best_seller", true).order("in_stock", { ascending: false }).order("created_at", { ascending: false }).limit(SHELF),
      db.from("public_best_sellers").select("product_id, units_sold").order("units_sold", { ascending: false }).limit(SHELF),
    ]);
    if (trending.error) report("trending", trending.error);
    if (newest.error) report("newest", newest.error);
    if (more.error) report("more", more.error);
    // Flash deals, pinned best sellers and sales counts need migration 0011: before it they are just empty, not an error.
    const soldRows = sold.error ? [] : ((sold.data ?? []) as unknown as { product_id: string; units_sold: number }[]);
    const pinnedProducts = pinned.error ? [] : asProducts(pinned.data);
    const soldIds = soldRows.map((r) => r.product_id).filter((id) => !pinnedProducts.some((p) => p.id === id));
    let soldProducts: ProductSummary[] = [];
    if (soldIds.length > 0) {
      const { data, error } = await withCardColumns((c) => db.from("public_products").select(c).in("id", soldIds));
      if (error) report("best sellers", error);
      else {
        const byId = new Map(asProducts(data).map((p) => [p.id, p]));
        soldProducts = soldIds.map((id) => byId.get(id)).filter((p): p is ProductSummary => Boolean(p));
      }
    }
    return {
      trending: asProducts(trending.data),
      newest: asProducts(newest.data),
      more: asProducts(more.data),
      flash: flash.error ? [] : asProducts(flash.data),
      best: [...pinnedProducts, ...soldProducts].slice(0, SHELF),
      failed: Boolean(trending.error || newest.error),
    };
  } catch (error) {
    report("home shelves", error);
    return { ...empty, failed: true };
  }
});

export interface CategoryShelf {
  category: Category;
  products: ProductSummary[];
}

/** Products shown under each category title on the home page. */
export const HOME_CATEGORY_SHELF_SIZE = 4;
/** Most categories the home page lists as shelves (one small query each). */
const MAX_HOME_CATEGORY_SHELVES = 12;

/**
 * One shelf per category for the home page: the newest products of that category (in stock first), one card per look-alike group.
 * A category whose products cannot be read is left out, so one bad read never empties the page.
 */
export async function getCategoryShelves(categories: Category[], size = HOME_CATEGORY_SHELF_SIZE): Promise<CategoryShelf[]> {
  if (!configured() || categories.length === 0) return [];
  const db = getPublicClient();
  const shelves = await Promise.all(
    categories.slice(0, MAX_HOME_CATEGORY_SHELVES).map(async (category): Promise<CategoryShelf | null> => {
      try {
        const { data, error } = await withCardColumns((c, heads) => {
          let q = db.from("public_products").select(c).eq("category_id", category.id);
          if (heads) q = q.eq("is_group_head", true);
          return q.order("in_stock", { ascending: false }).order("created_at", { ascending: false }).order("id").limit(size);
        });
        if (error) {
          report(`category shelf ${category.slug}`, error);
          return null;
        }
        const products = asProducts(data);
        return products.length > 0 ? { category, products } : null;
      } catch (error) {
        report(`category shelf ${category.slug}`, error);
        return null;
      }
    }),
  );
  return shelves.filter((shelf): shelf is CategoryShelf => shelf !== null);
}

/**
 * The next products of the home page's endless "All products" list, starting at `offset` (same order as the home page, so nothing is
 * repeated or skipped). One extra row is read to know whether there is more. `failed` is true when the database could not be read.
 */
export async function listMoreProducts(offset: number, size = MORE): Promise<{ items: ProductSummary[]; hasMore: boolean; failed: boolean }> {
  if (!configured()) return { items: [], hasMore: false, failed: false };
  try {
    const { data, error } = await withCardColumns((c, heads) => {
      let q = getPublicClient().from("public_products").select(c);
      if (heads) q = q.eq("is_group_head", true);
      return q.order("in_stock", { ascending: false }).order("created_at", { ascending: false }).order("id").range(offset, offset + size);
    });
    if (error) {
      if (error.code === "PGRST103") return { items: [], hasMore: false, failed: false };
      report("more products", error);
      return { items: [], hasMore: false, failed: true };
    }
    const rows = asProducts(data);
    return { items: rows.slice(0, size), hasMore: rows.length > size, failed: false };
  } catch (error) {
    report("more products", error);
    return { items: [], hasMore: false, failed: true };
  }
}

/** The Deals page: products with a struck-through price, flash deals first, then the biggest discount. Needs migration 0011. */
export async function listDeals(page: number): Promise<ListingResult> {
  const empty: ListingResult = { items: [], total: 0, failed: false, outOfRange: false };
  if (!configured()) return empty;
  try {
    const from = (page - 1) * PAGE_SIZE;
    const run = (heads: boolean) => {
      let q = getPublicClient().from("public_products").select(CARD_COLS, { count: "exact" }).not("discount_percent", "is", null);
      if (heads) q = q.eq("is_group_head", true);
      return q
        .order("in_stock", { ascending: false })
        .order("is_flash_deal", { ascending: false })
        .order("discount_percent", { ascending: false })
        .order("id")
        .range(from, from + PAGE_SIZE - 1);
    };
    // Without migration 0015 there is no group column: list every product, as before.
    let { data, count, error } = await run(true);
    if (isMissingColumn(error)) ({ data, count, error } = await run(false));
    if (error) {
      if (error.code === "PGRST103") return { ...empty, outOfRange: true };
      if (isMissingColumn(error)) return empty;
      report("deals", error);
      return { ...empty, failed: true };
    }
    return { items: asProducts(data), total: count ?? 0, failed: false, outOfRange: false };
  } catch (error) {
    report("deals", error);
    return { ...empty, failed: true };
  }
}
