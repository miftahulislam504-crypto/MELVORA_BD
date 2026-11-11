import { parseSocialSettings, type SocialSettings } from "../../src/lib/social/config";
import type { Candidate, Platform, PostStatus } from "../../src/lib/social/types";
import type { Db } from "../lib/supabase";

function fail(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what} failed: ${error.message}`);
}

export interface PostRow {
  id: number;
  product_id: string | null;
  platform: Platform;
  status: PostStatus;
  caption: string | null;
  image_url: string | null;
  link_url: string | null;
  price: number | null;
  attempts: number;
  size: string | null;
  error: string | null;
  error_kind: string | null;
  retryable: boolean;
  alerted: boolean;
}

const POST_COLUMNS = "id, product_id, platform, status, caption, image_url, link_url, price, attempts, size, error, error_kind, retryable, alerted";

const asPost = (r: Record<string, unknown>): PostRow => ({ ...(r as unknown as PostRow), price: r.price === null || r.price === undefined ? null : Number(r.price) });

export async function loadSettings(db: Db): Promise<SocialSettings> {
  const { data, error } = await db.from("app_settings").select("value").eq("key", "social").maybeSingle();
  fail("Loading social settings", error);
  return parseSocialSettings(data?.value);
}

interface CandidateRow {
  id: string;
  name: string;
  slug: string;
  product_code: string | null;
  category_id: number | null;
  category_slug: string | null;
  category_name: string | null;
  description_html: string | null;
  selling_price: number | string;
  compare_at_price: number | string | null;
  created_at: string;
  image_url: string;
  is_mirrored: boolean;
}

const asCandidate = (r: CandidateRow): Candidate => ({
  id: r.id,
  name: r.name,
  slug: r.slug,
  productCode: r.product_code,
  categoryId: r.category_id,
  categorySlug: r.category_slug,
  categoryName: r.category_name,
  descriptionHtml: r.description_html,
  sellingPrice: Number(r.selling_price),
  compareAtPrice: r.compare_at_price === null ? null : Number(r.compare_at_price),
  createdAt: r.created_at,
  imageUrl: r.image_url,
  isMirrored: Boolean(r.is_mirrored),
});

/** Products that may be posted now (database function social_candidates). */
export async function loadCandidates(db: Db, cooldownDays: number, newDays: number): Promise<Candidate[]> {
  const { data, error } = await db.rpc("social_candidates", { p_cooldown_days: cooldownDays, p_new_days: newDays, p_limit: 300 });
  fail("Loading candidates", error);
  return ((data ?? []) as CandidateRow[]).map(asCandidate);
}

/** One product by its code or address name, for a manual test post. Needs to be visible, in stock and have a picture. */
export async function findProductByRef(db: Db, ref: string): Promise<Candidate | null> {
  const { data, error } = await db
    .from("products")
    .select("id, name, slug, product_code, category_id, description_html, selling_price, compare_at_price, created_at, is_visible, is_discontinued, in_stock, categories(slug, name)")
    .or(`slug.eq.${ref.replace(/[,()]/g, "")},product_code.eq.${ref.replace(/[,()]/g, "")}`)
    .limit(1);
  fail("Finding the product", error);
  const row = (data ?? [])[0] as (Record<string, unknown> & { categories: { slug: string; name: string } | { slug: string; name: string }[] | null }) | undefined;
  if (!row) return null;
  if (!row.is_visible || row.is_discontinued || !row.in_stock) throw new Error("that product is hidden, discontinued or out of stock");
  const { data: images, error: imageError } = await db.from("product_images").select("url, is_mirrored").eq("product_id", row.id as string).order("is_mirrored", { ascending: false }).order("sort_order").order("id").limit(1);
  fail("Finding the picture", imageError);
  const image = (images ?? [])[0] as { url: string; is_mirrored: boolean } | undefined;
  if (!image) throw new Error("that product has no picture");
  const category = Array.isArray(row.categories) ? row.categories[0] : row.categories;
  return asCandidate({
    id: row.id as string,
    name: row.name as string,
    slug: row.slug as string,
    product_code: row.product_code as string | null,
    category_id: row.category_id as number | null,
    category_slug: category?.slug ?? null,
    category_name: category?.name ?? null,
    description_html: row.description_html as string | null,
    selling_price: row.selling_price as number,
    compare_at_price: row.compare_at_price as number | null,
    created_at: row.created_at as string,
    image_url: image.url,
    is_mirrored: image.is_mirrored,
  });
}

/** The most posts any one of these platforms has had since `sinceIso` (skipped ones do not count). */
export async function countSince(db: Db, platforms: Platform[], sinceIso: string): Promise<number> {
  let most = 0;
  for (const platform of platforms) {
    const { count, error } = await db.from("social_posts").select("id", { count: "exact", head: true }).eq("platform", platform).neq("status", "skipped").gte("created_at", sinceIso);
    fail("Counting today's posts", error);
    most = Math.max(most, count ?? 0);
  }
  return most;
}

/** Category ids of the latest posts, newest first, one per product. */
export async function recentCategoryIds(db: Db, n: number): Promise<(number | null)[]> {
  const { data, error } = await db.from("social_posts").select("product_id, products(category_id)").neq("status", "skipped").order("created_at", { ascending: false }).limit(n * 3);
  fail("Loading recent posts", error);
  const seen = new Set<string>();
  const out: (number | null)[] = [];
  for (const row of (data ?? []) as unknown as { product_id: string | null; products: { category_id: number | null } | { category_id: number | null }[] | null }[]) {
    if (!row.product_id || seen.has(row.product_id)) continue;
    seen.add(row.product_id);
    const p = Array.isArray(row.products) ? row.products[0] : row.products;
    out.push(p?.category_id ?? null);
    if (out.length >= n) break;
  }
  return out;
}

export interface NewPost {
  product_id: string;
  platform: Platform;
  caption: string;
  hashtags: string[];
  image_url: string;
  link_url: string;
  size: string;
  price: number;
  ai_source: string;
  dedupe_key: string;
  scheduled_at: string;
}

/** Insert a queued post. `duplicate` means the same product was already posted on this platform today. */
export async function insertPost(db: Db, post: NewPost): Promise<PostRow | "duplicate"> {
  const { data, error } = await db.from("social_posts").insert({ ...post, status: "queued", attempts: 0 }).select(POST_COLUMNS).single();
  if (error) {
    if (error.code === "23505") return "duplicate";
    throw new Error(`Saving the post failed: ${error.message}`);
  }
  return asPost(data as Record<string, unknown>);
}

export type PostPatch = Partial<{
  status: PostStatus;
  attempts: number;
  error: string | null;
  error_kind: string | null;
  retryable: boolean;
  next_attempt_at: string | null;
  external_post_id: string | null;
  external_url: string | null;
  posted_at: string | null;
  alerted: boolean;
}>;

export async function updatePost(db: Db, id: number, patch: PostPatch): Promise<void> {
  const { error } = await db.from("social_posts").update(patch).eq("id", id);
  fail("Updating the post", error);
}

/** Failed posts that may be tried again now. */
export async function loadRetryable(db: Db, platforms: Platform[], maxAttempts: number, nowIso: string, limit: number): Promise<PostRow[]> {
  if (platforms.length === 0) return [];
  const { data, error } = await db
    .from("social_posts")
    .select(POST_COLUMNS)
    .eq("status", "failed")
    .eq("retryable", true)
    .lt("attempts", maxAttempts)
    .in("platform", platforms)
    .or(`next_attempt_at.is.null,next_attempt_at.lte.${nowIso}`)
    .order("created_at")
    .limit(limit);
  fail("Loading posts to retry", error);
  return ((data ?? []) as Record<string, unknown>[]).map(asPost);
}

/** Posts left "queued" by a job that stopped halfway. Older than `olderThanIso`. */
export async function loadStuck(db: Db, olderThanIso: string): Promise<PostRow[]> {
  const { data, error } = await db.from("social_posts").select(POST_COLUMNS).eq("status", "queued").lt("created_at", olderThanIso).limit(20);
  fail("Loading stuck posts", error);
  return ((data ?? []) as Record<string, unknown>[]).map(asPost);
}

/** Final failures nobody has been told about yet. */
export async function loadUnalerted(db: Db, maxAttempts: number): Promise<(PostRow & { product_name: string | null; product_code: string | null })[]> {
  const { data, error } = await db
    .from("social_posts")
    .select(`${POST_COLUMNS}, products(name, product_code)`)
    .eq("status", "failed")
    .eq("alerted", false)
    .or(`retryable.eq.false,attempts.gte.${maxAttempts}`)
    .order("created_at")
    .limit(20);
  fail("Loading failures to report", error);
  return ((data ?? []) as unknown as (Record<string, unknown> & { products: { name: string; product_code: string | null } | { name: string; product_code: string | null }[] | null })[]).map((r) => {
    const p = Array.isArray(r.products) ? r.products[0] : r.products;
    return { ...asPost(r), product_name: p?.name ?? null, product_code: p?.product_code ?? null };
  });
}

export async function markAlerted(db: Db, ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await db.from("social_posts").update({ alerted: true }).in("id", ids);
  fail("Marking failures as reported", error);
}

export interface ProductNow {
  in_stock: boolean;
  is_visible: boolean;
  is_discontinued: boolean;
  selling_price: number | null;
}

export async function loadProductNow(db: Db, id: string): Promise<ProductNow | null> {
  const { data, error } = await db.from("products").select("in_stock, is_visible, is_discontinued, selling_price").eq("id", id).maybeSingle();
  fail("Checking the product", error);
  return data ? { ...(data as ProductNow), selling_price: data.selling_price === null ? null : Number(data.selling_price) } : null;
}
