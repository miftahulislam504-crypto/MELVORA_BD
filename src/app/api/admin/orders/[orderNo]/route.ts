import { parseAdminError } from "@/lib/admin-errors";
import { adminFail, adminRoute } from "@/lib/admin-auth";
import { validateOrderUpdate } from "@/lib/admin-orders";
import { getOrder } from "@/lib/admin-queries";
import { json, readJsonBody } from "@/lib/http";
import { normalizeOrderNo } from "@/lib/order-view";

export const dynamic = "force-dynamic";

type Params = { orderNo: string };

export const GET = adminRoute<Params>(async (_request, { db, params }) => {
  const order = await getOrder(db, params.orderNo);
  return order ? json({ ok: true, order }) : adminFail(404, "not_found", "That order was not found.");
});

/** Change an order: status, tracking code, supplier reference, payment, notes, cost. The database checks the rules. */
export const PATCH = adminRoute<Params>(async (request, { db, params }) => {
  const orderNo = normalizeOrderNo(params.orderNo);
  if (!orderNo) return adminFail(404, "not_found", "That order was not found.");
  const body = await readJsonBody(request, 4_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const update = validateOrderUpdate(body.value);
  if (!update.ok) return adminFail(400, "invalid_request", update.message);

  const { error } = await db.rpc("admin_update_order", { p: { order_no: orderNo, ...update.payload } });
  if (error) {
    const failure = parseAdminError(error.message);
    if (failure.status === 500) console.error("[admin] order update failed:", error.message);
    return adminFail(failure.status, failure.code, failure.message);
  }
  const order = await getOrder(db, orderNo);
  return order ? json({ ok: true, order }) : adminFail(404, "not_found", "That order was not found.");
});
