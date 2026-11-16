import { adminFail, adminRoute } from "@/lib/admin-auth";
import { cancelAtDropbazar, sendToDropbazar } from "@/lib/dropbazar-actions";
import { dropbazarConfigFromEnv } from "@/lib/dropbazar-api";
import { json, readJsonBody } from "@/lib/http";
import { normalizeOrderNo } from "@/lib/order-view";

export const dynamic = "force-dynamic";

type Params = { orderNo: string };

/**
 * Work with DropbazarBD for one order. body = { action: "check" | "send" | "cancel", thanaId?: number }
 * check: asks DropbazarBD to price the order (nothing is created). send: places it. cancel: cancels the DropbazarBD part.
 */
export const POST = adminRoute<Params>(async (request, { db, params }) => {
  const orderNo = normalizeOrderNo(params.orderNo);
  if (!orderNo) return adminFail(404, "not_found", "That order was not found.");
  const body = await readJsonBody(request, 2_000);
  if (!body.ok || typeof body.value !== "object" || body.value === null) return adminFail(400, "invalid_request", "Invalid request.");
  const { action, thanaId } = body.value as { action?: unknown; thanaId?: unknown };
  if (action !== "check" && action !== "send" && action !== "cancel") return adminFail(400, "invalid_request", "Unknown action.");
  const thana = thanaId === undefined || thanaId === null ? undefined : Number(thanaId);
  if (thana !== undefined && (!Number.isInteger(thana) || thana < 1)) return adminFail(400, "invalid_request", "Invalid thana.");

  const api = dropbazarConfigFromEnv();
  if (!api) return adminFail(503, "setup_needed", "DROPBAZAR_API_KEY is not set on the website (Cloudflare > Variables and Secrets).");

  const ctx = { db, api };
  const result = action === "cancel" ? await cancelAtDropbazar(ctx, orderNo) : await sendToDropbazar(ctx, orderNo, { place: action === "send", thanaId: thana });
  return json(result);
});
