import { ensureCustomer, getAuthUser } from "@/lib/account";
import { json, readJsonBody } from "@/lib/http";
import { clientAddress, RULES } from "@/lib/rate-limit";
import { enforceLimits } from "@/lib/rate-limit-server";
import { GENERIC_FAILURE } from "@/lib/order-errors";
import { submitOrder } from "@/lib/order-service";
import { getAdminClient } from "@/lib/supabase";
import { sendOrderAlert } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/** Place an order. Guests can order; a signed-in customer's order is also linked to their account. */
export async function POST(request: Request) {
  const limited = await enforceLimits([{ rule: RULES.ordersIp, subject: clientAddress(request.headers) }]);
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) return json({ ok: false, error: { code: "invalid_request", message: "This order could not be processed." } }, body.status);

  try {
    const admin = getAdminClient();
    const user = await getAuthUser(request);
    const customerId = user ? ((await ensureCustomer(user))?.id ?? null) : null;

    const response = await submitOrder(
      { body: body.value, customerId },
      {
        createOrder: async (payload) => {
          const { data, error } = await admin.rpc("create_order", { p: payload });
          // Rejections the customer can fix start with ORDER_ERROR. Anything else is a real fault: record it for the owner.
          if (error && !error.message.includes("ORDER_ERROR:")) console.error("[orders] database error:", error.message);
          return { data, error: error ? { message: error.message } : null };
        },
        notify: sendOrderAlert,
      },
    );
    return json(response.body, response.status);
  } catch (error) {
    console.error("[orders] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: { code: GENERIC_FAILURE.code, message: GENERIC_FAILURE.message } }, GENERIC_FAILURE.status);
  }
}
