import { listMoreProducts } from "@/lib/catalog";
import { json } from "@/lib/http";
import { parseOffset } from "@/lib/listing";
import { clientAddress, RULES } from "@/lib/rate-limit";
import { enforceLimits } from "@/lib/rate-limit-server";

export const dynamic = "force-dynamic";

/** The next screenful of the home page's endless product list: GET /api/products?offset=22. Reads public views only. */
export async function GET(request: Request) {
  const limited = await enforceLimits([{ rule: RULES.productsIp, subject: clientAddress(request.headers) }]);
  if (limited) return limited;

  const offset = parseOffset(new URL(request.url).searchParams.get("offset"));
  if (offset === null) return json({ ok: false, error: { code: "invalid_request", message: "Invalid request." } }, 400);

  const result = await listMoreProducts(offset);
  if (result.failed) return json({ ok: false, error: { code: "server_error", message: "We could not load more products right now." } }, 503);
  return json({ ok: true, items: result.items, hasMore: result.hasMore });
}
