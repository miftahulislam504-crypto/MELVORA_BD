import assert from "node:assert/strict";
import { test } from "node:test";
import { ORDER_FILTERS, parseOrderListQuery, statusesFor, toAdminListItem, toAdminOrder, validateOrderUpdate, variantIdsOf } from "./admin-orders";

const row = {
  order_no: "MSB-1001", status: "confirmed", payment_method: "cod", payment_status: "unpaid", subtotal: "1647.00", shipping_fee: 60, discount_total: 0, total: 1707,
  notes: "Call first", admin_note: "VIP", fulfillment_cost: "70.00", supplier_order_ref: null, tracking_code: null,
  customer_name: "Rahim Uddin", customer_phone: "01712345678", customer_email: "r@example.com", created_at: "2026-11-07T10:00:00Z", updated_at: "2026-11-07T11:00:00Z",
  shipping_address: { division: "Dhaka", district: "Dhaka", area: "Mirpur", address_line: "House 4, Road 2", name: "Rahim Uddin" },
  order_items: [
    { id: 2, variant_ids: [101, 103], name_snapshot: "Sneaker", variant_label: "Colour: Black, Size: 42", quantity: 1, unit_price: 1299, unit_cost: 900, thumbnail_url: null,
      products: { slug: "sneaker", supplier_product_id: 55, product_code: "SN-1", in_stock: true, is_discontinued: false, is_visible: true, cost_price: 950 } },
    { id: 1, variant_ids: [], name_snapshot: "Plain Tee", variant_label: null, quantity: 2, unit_price: 549, unit_cost: null, thumbnail_url: null, products: null },
  ],
  order_events: [{ id: 2, status: "confirmed", note: "We called you", created_at: "2026-11-07T11:00:00Z" }, { id: 1, status: "pending", note: "Order placed", created_at: "2026-11-07T10:00:00Z" }],
};
const variants = [{ id: 101, supplier_variant_id: 7, supplier_attribute_id: 2, option_name: "Size", option_value: "42", in_stock: true }, { id: 103, supplier_variant_id: 9, supplier_attribute_id: 3, option_name: "Colour", option_value: "Black", in_stock: false }];

test("the inbox query is forgiving and defaults to new orders", () => {
  assert.deepEqual(parseOrderListQuery(new URLSearchParams("")), { filter: "new", q: "", page: 1 });
  assert.deepEqual(parseOrderListQuery(new URLSearchParams("filter=shipped&q=017 123&page=3")), { filter: "shipped", q: "017 123", page: 3 });
  assert.equal(parseOrderListQuery(new URLSearchParams("filter=bogus")).filter, "new");
  assert.deepEqual(statusesFor("closed"), ["cancelled", "returned"]);
  assert.deepEqual(statusesFor("all"), []);
  assert.equal(ORDER_FILTERS.length, 7);
});

test("toAdminListItem adds the delay and stock flags", () => {
  const item = toAdminListItem(row, new Map([["MSB-1001", 30.5]]), new Set(["MSB-1001"]));
  assert.equal(item?.itemCount, 3);
  assert.equal(item?.delayedHours, 30.5);
  assert.equal(item?.unavailable, true);
  assert.equal(item?.district, "Dhaka");
  const plain = toAdminListItem(row, new Map(), new Set());
  assert.equal(plain?.delayedHours, null);
  assert.equal(plain?.unavailable, false);
  assert.equal(toAdminListItem({ order_no: "x", status: "weird" }, new Map(), new Set()), null);
});

test("toAdminOrder shows everything the admin needs, sorted, with supplier ids joined in", () => {
  const o = toAdminOrder(row, variants);
  assert.ok(o);
  assert.deepEqual(o.items.map((i) => i.name), ["Plain Tee", "Sneaker"]);
  assert.deepEqual(o.events.map((e) => e.status), ["pending", "confirmed"]);
  const sneaker = o.items[1];
  assert.deepEqual(sneaker.variants.map((v) => v.supplierVariantId), [7, 9]);
  assert.equal(sneaker.product?.supplierProductId, 55);
  assert.equal(o.items[0].product, null);
  assert.equal(o.customer.phone, "01712345678");
  assert.equal(o.address.addressLine, "House 4, Road 2");
  assert.equal(o.adminNote, "VIP");
  assert.equal(o.fulfillmentCost, 70);
  assert.equal(o.margin, 399, "only the item with a known cost counts");
  assert.equal(o.marginIncomplete, true);
});

test("toAdminOrder accepts the product as a one-item list and rejects broken rows", () => {
  const listy = { ...row, order_items: [{ ...row.order_items[0], products: [row.order_items[0].products] }] };
  assert.equal(toAdminOrder(listy, variants)?.items[0].product?.slug, "sneaker");
  assert.equal(toAdminOrder({ status: "pending" }, []), null);
  assert.equal(toAdminOrder(null, []), null);
});

test("variantIdsOf lists each chosen option once", () => {
  assert.deepEqual(variantIdsOf({ order_items: [{ variant_ids: [101, 103] }, { variant_ids: [101] }, { variant_ids: [] }, {}] }).sort(), [101, 103]);
  assert.deepEqual(variantIdsOf(null), []);
});

test("validateOrderUpdate builds the database payload from only what was sent", () => {
  assert.deepEqual(validateOrderUpdate({ status: "shipped", trackingCode: "  PTH 123 ", eventNote: "On its way" }), { ok: true, payload: { status: "shipped", tracking_code: "PTH 123", event_note: "On its way" } });
  assert.deepEqual(validateOrderUpdate({ adminNote: "", fulfillmentCost: null }), { ok: true, payload: { admin_note: "", fulfillment_cost: null } });
  assert.deepEqual(validateOrderUpdate({ fulfillmentCost: 70.456, paymentStatus: "paid" }), { ok: true, payload: { fulfillment_cost: 70.46, payment_status: "paid" } });
});

test("a note for the customer without a status change is dropped, not saved", () => {
  assert.deepEqual(validateOrderUpdate({ eventNote: "hi", adminNote: "x" }), { ok: true, payload: { admin_note: "x" } });
  assert.ok(!validateOrderUpdate({ eventNote: "hi" }).ok);
});

test("validateOrderUpdate refuses bad input", () => {
  const bad: unknown[] = [{}, null, "x", { status: "flying" }, { status: 3 }, { trackingCode: 5 }, { trackingCode: "x".repeat(81) }, { adminNote: "x".repeat(1001) }, { paymentStatus: "maybe" }, { fulfillmentCost: -1 }, { fulfillmentCost: "70" }, { fulfillmentCost: 2_000_000 }, { fulfillmentCost: Number.NaN }];
  for (const input of bad) assert.ok(!validateOrderUpdate(input).ok, JSON.stringify(input));
});
