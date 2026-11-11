import { json, readJsonBody } from "@/lib/http";
import { normalizeOrderNo, ORDER_SELECT } from "@/lib/order-view";
import { clientAddress, RULES } from "@/lib/rate-limit";
import { enforceLimits } from "@/lib/rate-limit-server";
import { trackOrder } from "@/lib/order-service";
import { getAdminClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** Order status for someone who knows the order number and the phone number used for it. */
export async function POST(request: Request) {
  const address = clientAddress(request.headers);
  const limitedByAddress = await enforceLimits([{ rule: RULES.trackIp, subject: address }]);
  if (limitedByAddress) return limitedByAddress;

  const body = await readJsonBody(request, 2_000);
  if (!body.ok) return json({ ok: false, error: { code: "invalid_request", message: "Please enter your order number and phone number." } }, body.status);

  // Guessing someone else's phone number needs many tries on ONE order number, so that number is limited from every address together.
  const orderNo = normalizeOrderNo((body.value as { orderNo?: unknown } | null)?.orderNo);
  const limitedByOrder = await enforceLimits([{ rule: RULES.trackOrder, subject: orderNo }]);
  if (limitedByOrder) return limitedByOrder;

  try {
    const admin = getAdminClient();
    const response = await trackOrder(body.value, {
      findOrder: async (orderNo, phone) => {
        const { data, error } = await admin.from("orders").select(ORDER_SELECT).eq("order_no", orderNo).eq("customer_phone", phone).maybeSingle();
        return { data, error: error ? { message: error.message } : null };
      },
    });
    return json(response.body, response.status);
  } catch (error) {
    console.error("[track] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: { code: "server_error", message: "We could not look up your order right now. Please try again in a moment." } }, 500);
  }
}
