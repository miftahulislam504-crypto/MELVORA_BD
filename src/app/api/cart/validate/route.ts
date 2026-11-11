import { parseCartItems } from "@/lib/cart";
import { resolveCartLines, type ProductRow, type VariantRow } from "@/lib/cart-resolve";
import { json, readJsonBody } from "@/lib/http";
import { clientAddress, RULES } from "@/lib/rate-limit";
import { enforceLimits } from "@/lib/rate-limit-server";
import { getPublicClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** Current name, price, picture and availability for the items in a cart. Reads public views only. */
export async function POST(request: Request) {
  const limited = await enforceLimits([{ rule: RULES.cartIp, subject: clientAddress(request.headers) }]);
  if (limited) return limited;

  const body = await readJsonBody(request, 6_000);
  const items = body.ok && typeof body.value === "object" && body.value !== null ? parseCartItems((body.value as { items?: unknown }).items) : null;
  if (!items) return json({ ok: false, error: { code: "invalid_request", message: "Invalid cart." } }, 400);

  try {
    const db = getPublicClient();
    const ids = [...new Set(items.map((l) => l.productId))];
    const [products, variants] = await Promise.all([
      db.from("public_products").select("id, slug, name, thumbnail_url, selling_price, compare_at_price, in_stock").in("id", ids),
      db.from("public_product_variants").select("id, product_id, option_name, option_value, in_stock").in("product_id", ids),
    ]);
    if (products.error || variants.error) {
      console.error("[cart] lookup failed:", products.error?.message ?? variants.error?.message);
      return json({ ok: false, error: { code: "server_error", message: "We could not check your cart right now." } }, 503);
    }
    return json({ ok: true, lines: resolveCartLines(items, (products.data ?? []) as unknown as ProductRow[], (variants.data ?? []) as unknown as VariantRow[]) });
  } catch (error) {
    console.error("[cart] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: { code: "server_error", message: "We could not check your cart right now." } }, 503);
  }
}
