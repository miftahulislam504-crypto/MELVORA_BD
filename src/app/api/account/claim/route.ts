import { ensureCustomer, getAuthUser } from "@/lib/account";
import { json, readJsonBody } from "@/lib/http";
import { claimOrder } from "@/lib/order-service";
import { normalizeOrderNo } from "@/lib/order-view";
import { clientAddress, RULES } from "@/lib/rate-limit";
import { enforceLimits } from "@/lib/rate-limit-server";
import { getAdminClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** Add an order that was placed as a guest to the signed-in account. Needs the order number and its phone number. */
export async function POST(request: Request) {
  const limitedByAddress = await enforceLimits([{ rule: RULES.claimIp, subject: clientAddress(request.headers) }]);
  if (limitedByAddress) return limitedByAddress;

  const body = await readJsonBody(request, 2_000);
  if (!body.ok) return json({ ok: false, error: { code: "invalid_request", message: "Invalid request." } }, body.status);

  const orderNo = normalizeOrderNo((body.value as { orderNo?: unknown } | null)?.orderNo);
  const limitedByOrder = await enforceLimits([{ rule: RULES.claimOrder, subject: orderNo }]);
  if (limitedByOrder) return limitedByOrder;

  try {
    const user = await getAuthUser(request);
    if (!user) return json({ ok: false, error: { code: "unauthorized", message: "Please sign in." } }, 401);
    const customer = await ensureCustomer(user);
    if (!customer) return json({ ok: false, error: { code: "server_error", message: "Something went wrong. Please try again in a moment." } }, 500);

    const admin = getAdminClient();
    const response = await claimOrder(body.value, {
      claim: async (orderNo, phone) => {
        const { data, error } = await admin.from("orders").update({ customer_id: customer.id }).eq("order_no", orderNo).eq("customer_phone", phone).is("customer_id", null).select("order_no");
        return { data, error: error ? { message: error.message } : null };
      },
    });
    return json(response.body, response.status);
  } catch (error) {
    console.error("[claim] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: { code: "server_error", message: "Something went wrong. Please try again in a moment." } }, 500);
  }
}
