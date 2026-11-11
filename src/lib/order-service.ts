import { parseCartItems } from "./cart";
import { validateCheckout, type CheckoutValues, type FieldErrors } from "./checkout";
import { GENERIC_FAILURE, ORDER_DECLINED, parseOrderError, type OrderErrorCode } from "./order-errors";
import { normalizeOrderNo, toTrackedOrder } from "./order-view";
import { normalizeBdPhone } from "./phone";
import { parseRiskFlags } from "./risk";
import { computeShipping } from "./shipping";

/**
 * The logic behind the order, tracking and claim API routes. The database is passed in as small functions,
 * so every branch can be tested without a database. The routes (src/app/api) only connect these to Supabase.
 */

export interface DbResult {
  data: unknown;
  error: { message: string } | null;
}

export interface OrderNotice {
  orderId: string;
  orderNo: string;
  total: number;
  customer: CheckoutValues;
  /** Warning signs found when the order was placed (see risk.ts). Empty for most orders. */
  riskFlags?: string[];
}

export interface OrderDeps {
  createOrder: (payload: Record<string, unknown>) => Promise<DbResult>;
  /** Called once for a new order. Failures are swallowed: an alert must never fail an order. */
  notify?: (notice: OrderNotice) => Promise<void>;
}

export interface ServiceResponse {
  status: number;
  body: Record<string, unknown>;
}

const fail = (status: number, code: OrderErrorCode | "not_found", message: string, extra: Record<string, unknown> = {}): ServiceResponse => ({
  status,
  body: { ok: false, error: { code, message }, ...extra },
});

const KEY = /^[A-Za-z0-9_-]{16,64}$/;
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export async function submitOrder(input: { body: unknown; customerId: string | null }, deps: OrderDeps): Promise<ServiceResponse> {
  const body = rec(input.body);

  // The hidden "website" field is invisible to people; only form-filling bots complete it.
  if (typeof body.website === "string" && body.website.trim() !== "") return fail(400, "invalid_request", "This order could not be processed.");
  if (typeof body.idempotencyKey !== "string" || !KEY.test(body.idempotencyKey)) return fail(400, "invalid_request", "This order could not be processed. Please reload the page and try again.");

  const customer = validateCheckout(body.customer);
  if (!customer.ok) return fail(422, "invalid_customer", "Please correct the highlighted fields.", { fieldErrors: customer.errors satisfies FieldErrors });

  const items = parseCartItems(body.items);
  if (!items) return fail(400, "invalid_items", "Your cart is empty or has invalid items. Please review your cart.");

  const expected = body.expectedTotal;
  if (expected !== undefined && (typeof expected !== "number" || !Number.isFinite(expected) || expected < 0)) return fail(400, "invalid_request", "This order could not be processed.");

  const c = customer.value;
  const shipping = computeShipping(c.district);

  const result = await deps.createOrder({
    idempotency_key: body.idempotencyKey,
    customer_id: input.customerId,
    customer_name: c.name,
    customer_phone: c.phone,
    customer_email: c.email,
    shipping_address: { name: c.name, phone: c.phone, division: c.division, district: c.district, area: c.area, address_line: c.address },
    notes: c.notes,
    shipping_fee: shipping.fee,
    ...(expected !== undefined ? { expected_total: expected } : {}),
    items: items.map((l) => ({ product_id: l.productId, variant_ids: l.variantIds, quantity: l.quantity })),
  });

  if (result.error) {
    const failure = parseOrderError(result.error.message);
    return fail(failure.status, failure.code, failure.message, failure.newTotal !== undefined ? { newTotal: failure.newTotal } : {});
  }

  const data = rec(result.data);
  if (data.blocked === true) return fail(ORDER_DECLINED.status, ORDER_DECLINED.code, ORDER_DECLINED.message);
  if (typeof data.order_no !== "string" || typeof data.id !== "string") return fail(GENERIC_FAILURE.status, GENERIC_FAILURE.code, GENERIC_FAILURE.message);

  const duplicate = data.duplicate === true;
  const total = Number(data.total);
  if (!duplicate && deps.notify) {
    try {
      await deps.notify({ orderId: data.id, orderNo: data.order_no, total, customer: c, riskFlags: parseRiskFlags(data.risk_flags) });
    } catch {
      // Ignored on purpose.
    }
  }

  return {
    status: duplicate ? 200 : 201,
    body: { ok: true, orderNo: data.order_no, subtotal: Number(data.subtotal), shippingFee: Number(data.shipping_fee), total, duplicate },
  };
}

export interface TrackDeps {
  findOrder: (orderNo: string, phone: string) => Promise<DbResult>;
}

const NOT_FOUND = "We could not find an order with those details. Check the order number and the phone number you used.";

/** An order is shown only to someone who knows both its number and its phone number. */
export async function trackOrder(body: unknown, deps: TrackDeps): Promise<ServiceResponse> {
  const input = rec(body);
  const orderNo = normalizeOrderNo(input.orderNo);
  const phone = normalizeBdPhone(typeof input.phone === "string" ? input.phone : "");
  if (!orderNo || !phone) return fail(404, "not_found", NOT_FOUND);

  const result = await deps.findOrder(orderNo, phone);
  if (result.error) return fail(500, "server_error", "We could not look up your order right now. Please try again in a moment.");
  const order = toTrackedOrder(result.data);
  if (!order) return fail(404, "not_found", NOT_FOUND);
  return { status: 200, body: { ok: true, order } };
}

export interface ClaimDeps {
  /** Link an order to the account when the number and phone match and it has no account yet. Returns the rows changed. */
  claim: (orderNo: string, phone: string) => Promise<DbResult>;
}

export async function claimOrder(body: unknown, deps: ClaimDeps): Promise<ServiceResponse> {
  const input = rec(body);
  const orderNo = normalizeOrderNo(input.orderNo);
  const phone = normalizeBdPhone(typeof input.phone === "string" ? input.phone : "");
  const message = "We could not find an order to add with those details. It may already be on an account.";
  if (!orderNo || !phone) return fail(404, "not_found", message);

  const result = await deps.claim(orderNo, phone);
  if (result.error) return fail(500, "server_error", "We could not add the order right now. Please try again in a moment.");
  if (!Array.isArray(result.data) || result.data.length === 0) return fail(404, "not_found", message);
  return { status: 200, body: { ok: true, orderNo } };
}
