import { json, readJsonBody } from "@/lib/http";
import { clientAddress, RULES } from "@/lib/rate-limit";
import { enforceLimits } from "@/lib/rate-limit-server";
import { getPublicClient } from "@/lib/supabase";
import { MAX_WISHLIST, normalizeIds } from "@/lib/wishlist";

export const dynamic = "force-dynamic";

const COLUMNS: string = "id, category_id, name, slug, selling_price, compare_at_price, thumbnail_url, in_stock, is_featured, created_at";
const EXTRA: string = `${COLUMNS}, rating_avg, rating_count, is_flash_deal, is_best_seller, discount_percent`;

/** Current details for the products saved in a browser's wishlist. Reads the public view only, so hidden products simply do not come back. */
export async function POST(request: Request) {
  const limited = await enforceLimits([{ rule: RULES.cartIp, subject: clientAddress(request.headers) }]);
  if (limited) return limited;

  const body = await readJsonBody(request, 4_000);
  const raw = body.ok && typeof body.value === "object" && body.value !== null ? (body.value as { ids?: unknown }).ids : null;
  if (!Array.isArray(raw) || raw.length > MAX_WISHLIST) return json({ ok: false, error: { code: "invalid_request", message: "Invalid wishlist." } }, 400);
  const ids = normalizeIds(raw);
  if (ids.length === 0) return json({ ok: true, items: [] });

  try {
    const db = getPublicClient();
    let result = await db.from("public_products").select(EXTRA).in("id", ids);
    // A database without migration 0011 has no rating columns: ask again for the older ones.
    if (result.error && (result.error.code === "42703" || /does not exist/i.test(result.error.message))) result = await db.from("public_products").select(COLUMNS).in("id", ids);
    if (result.error) {
      console.error("[wishlist] lookup failed:", result.error.message);
      return json({ ok: false, error: { code: "server_error", message: "We could not load your wishlist right now." } }, 503);
    }
    const byId = new Map(((result.data ?? []) as unknown as { id: string }[]).map((p) => [p.id, p]));
    // Same order as saved (newest first); products that are gone are left out.
    return json({ ok: true, items: ids.map((id) => byId.get(id)).filter(Boolean) });
  } catch (error) {
    console.error("[wishlist] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: { code: "server_error", message: "We could not load your wishlist right now." } }, 503);
  }
}
