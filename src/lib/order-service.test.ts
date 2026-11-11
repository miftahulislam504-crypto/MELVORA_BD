import assert from "node:assert/strict";
import { test } from "node:test";
import { claimOrder, submitOrder, trackOrder, type DbResult, type OrderDeps } from "./order-service";

const P = "11111111-1111-4111-8111-111111111111";
const KEY = "0f8fad5b-d9cb-469f-a165-70867728950e";
const customer = { name: "Rahim Uddin", phone: "01712345678", email: "", district: "Dhaka", area: "Mirpur", address: "House 4, Road 2", notes: "" };
const okBody = () => ({ idempotencyKey: KEY, expectedTotal: 609, customer, items: [{ productId: P, variantIds: [], quantity: 1 }] });
const created: DbResult = { data: { id: "ord-1", order_no: "MSB-1001", subtotal: 549, shipping_fee: 60, total: 609, duplicate: false }, error: null };

function deps(result: DbResult = created) {
  const calls: Record<string, unknown>[] = [];
  const notices: unknown[] = [];
  const d: OrderDeps = {
    createOrder: async (payload) => {
      calls.push(payload);
      return result;
    },
    notify: async (n) => {
      notices.push(n);
    },
  };
  return { d, calls, notices };
}

test("a valid order reaches the database with server-computed shipping and no prices from the client", async () => {
  const { d, calls, notices } = deps();
  const res = await submitOrder({ body: { ...okBody(), items: [{ productId: P, variantIds: [], quantity: 1, price: 1 }] }, customerId: "cust-1" }, d);
  assert.equal(res.status, 201);
  assert.deepEqual(res.body, { ok: true, orderNo: "MSB-1001", subtotal: 549, shippingFee: 60, total: 609, duplicate: false });
  assert.equal(calls.length, 1);
  const payload = calls[0];
  assert.equal(payload.shipping_fee, 60);
  assert.equal(payload.customer_id, "cust-1");
  assert.equal(payload.customer_phone, "01712345678");
  assert.equal(payload.expected_total, 609);
  assert.deepEqual(payload.items, [{ product_id: P, variant_ids: [], quantity: 1 }]);
  assert.equal(notices.length, 1);
});

test("a district outside Dhaka is charged the outside fee", async () => {
  const { d, calls } = deps();
  await submitOrder({ body: { ...okBody(), customer: { ...customer, district: "Sylhet" } }, customerId: null }, d);
  assert.equal(calls[0].shipping_fee, 120);
});

test("a repeated order key returns the existing order without a second alert", async () => {
  const { d, notices } = deps({ data: { id: "ord-1", order_no: "MSB-1001", subtotal: 549, shipping_fee: 60, total: 609, duplicate: true }, error: null });
  const res = await submitOrder({ body: okBody(), customerId: null }, d);
  assert.equal(res.status, 200);
  assert.equal(res.body.duplicate, true);
  assert.equal(notices.length, 0);
});

test("bad requests are rejected before the database is touched", async () => {
  const cases: [string, unknown][] = [
    ["honeypot filled", { ...okBody(), website: "http://spam" }],
    ["missing key", { ...okBody(), idempotencyKey: undefined }],
    ["short key", { ...okBody(), idempotencyKey: "abc" }],
    ["no items", { ...okBody(), items: [] }],
    ["bad quantity", { ...okBody(), items: [{ productId: P, variantIds: [], quantity: 50 }] }],
    ["bad expected total", { ...okBody(), expectedTotal: "free" }],
    ["not an object", "hello"],
  ];
  for (const [name, body] of cases) {
    const { d, calls } = deps();
    const res = await submitOrder({ body, customerId: null }, d);
    assert.ok(res.status >= 400 && res.status < 500, name);
    assert.equal(calls.length, 0, name);
  }
});

test("invalid customer details come back as field errors (422)", async () => {
  const { d, calls } = deps();
  const res = await submitOrder({ body: { ...okBody(), customer: { ...customer, phone: "123", district: "Mirpur" } }, customerId: null }, d);
  assert.equal(res.status, 422);
  assert.deepEqual(Object.keys(res.body.fieldErrors as object).sort(), ["district", "phone"]);
  assert.equal(calls.length, 0);
});

test("database errors become friendly messages; unknown ones leak nothing", async () => {
  const stock = await submitOrder({ body: okBody(), customerId: null }, deps({ data: null, error: { message: "ORDER_ERROR:out_of_stock:Cap" } }).d);
  assert.equal(stock.status, 409);
  assert.match(JSON.stringify(stock.body), /Cap/);

  const price = await submitOrder({ body: okBody(), customerId: null }, deps({ data: null, error: { message: "ORDER_ERROR:price_changed:700.00" } }).d);
  assert.equal(price.status, 409);
  assert.equal(price.body.newTotal, 700);

  const odd = await submitOrder({ body: okBody(), customerId: null }, deps({ data: null, error: { message: 'duplicate key value violates unique constraint "orders_pkey"' } }).d);
  assert.equal(odd.status, 500);
  assert.ok(!JSON.stringify(odd.body).includes("orders_pkey"));
});

test("a failing alert never fails the order", async () => {
  const d: OrderDeps = {
    createOrder: async () => created,
    notify: async () => {
      throw new Error("telegram down");
    },
  };
  assert.equal((await submitOrder({ body: okBody(), customerId: null }, d)).status, 201);
});

test("trackOrder needs both the order number and the phone, and says nothing about which is wrong", async () => {
  const found: DbResult = { data: { order_no: "MSB-1001", status: "pending", shipping_address: { name: "Rahim Uddin", district: "Dhaka", area: "Mirpur" }, order_items: [], order_events: [] }, error: null };
  let asked: [string, string] | null = null;
  const d = {
    findOrder: async (orderNo: string, phone: string) => {
      asked = [orderNo, phone];
      return found;
    },
  };
  const ok = await trackOrder({ orderNo: "msb 1001", phone: "+8801712345678" }, d);
  assert.equal(ok.status, 200);
  assert.deepEqual(asked, ["MSB-1001", "01712345678"]);

  const noPhone = await trackOrder({ orderNo: "MSB-1001", phone: "12" }, d);
  const noOrder = await trackOrder({ orderNo: "x", phone: "01712345678" }, d);
  const missing = await trackOrder({ orderNo: "MSB-1001", phone: "01712345678" }, { findOrder: async () => ({ data: null, error: null }) });
  for (const res of [noPhone, noOrder, missing]) assert.equal(res.status, 404);
  assert.deepEqual(noPhone.body, noOrder.body);
  assert.deepEqual(noPhone.body, missing.body);

  const broken = await trackOrder({ orderNo: "MSB-1001", phone: "01712345678" }, { findOrder: async () => ({ data: null, error: { message: "boom" } }) });
  assert.equal(broken.status, 500);
});

test("claimOrder links only an unlinked order that matches both number and phone", async () => {
  let args: [string, string] | null = null;
  const claim = (rows: unknown[]) => async (orderNo: string, phone: string) => {
    args = [orderNo, phone];
    return { data: rows, error: null } as DbResult;
  };
  assert.equal((await claimOrder({ orderNo: "1001", phone: "01712345678" }, { claim: claim([{ order_no: "MSB-1001" }]) })).status, 200);
  assert.deepEqual(args, ["MSB-1001", "01712345678"]);
  assert.equal((await claimOrder({ orderNo: "1001", phone: "01712345678" }, { claim: claim([]) })).status, 404);
  assert.equal((await claimOrder({ orderNo: "nope", phone: "01712345678" }, { claim: claim([{}]) })).status, 404);
});

// ---------------------------------------------------------------- Phase 10: blocked customers and warning signs

test("a blocked customer gets a neutral refusal: no order, no alert, and nothing about why", async () => {
  const { d, notices } = deps({ data: { blocked: true }, error: null });
  const res = await submitOrder({ body: okBody(), customerId: null }, d);
  assert.equal(res.status, 403);
  assert.deepEqual(res.body, { ok: false, error: { code: "order_declined", message: "We could not accept this order online. Please contact us to place it." } });
  assert.equal(notices.length, 0);
  assert.doesNotMatch(JSON.stringify(res.body), /block|list|fraud|fake/i);
});

test("warning signs from the database reach the alert; unknown ones are dropped", async () => {
  const { d, notices } = deps({ data: { id: "ord-2", order_no: "MSB-1002", subtotal: 549, shipping_fee: 60, total: 609, duplicate: false, risk_flags: ["past_cancelled", "bogus"] }, error: null });
  const res = await submitOrder({ body: okBody(), customerId: null }, d);
  assert.equal(res.status, 201);
  assert.deepEqual(res.body, { ok: true, orderNo: "MSB-1002", subtotal: 549, shippingFee: 60, total: 609, duplicate: false }, "the customer is never told about flags");
  assert.deepEqual((notices[0] as { riskFlags: string[] }).riskFlags, ["past_cancelled"]);
});

test("an order without flags has an empty list", async () => {
  const { d, notices } = deps();
  await submitOrder({ body: okBody(), customerId: null }, d);
  assert.deepEqual((notices[0] as { riskFlags: string[] }).riskFlags, []);
});
