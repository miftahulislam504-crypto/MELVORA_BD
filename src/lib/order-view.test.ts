import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeOrderNo, toTrackedOrder } from "./order-view";

const row = {
  order_no: "MSB-1001",
  status: "shipped",
  payment_method: "cod",
  payment_status: "unpaid",
  subtotal: "2397.00",
  shipping_fee: 60,
  total: 2457,
  tracking_code: "PTH123",
  customer_name: "Rahim Uddin",
  created_at: "2026-11-07T10:00:00Z",
  shipping_address: { name: "Rahim Uddin", phone: "01711111111", district: "Dhaka", area: "Mirpur", address_line: "House 1, Road 2" },
  supplier_order_ref: "SECRET-REF",
  customer_email: "rahim@example.com",
  order_items: [
    { id: 2, name_snapshot: "Sneaker", variant_label: "Size: 42", quantity: 1, unit_price: 1299, unit_cost: 900, thumbnail_url: "http://img/b.webp" },
    { id: 1, name_snapshot: "Plain Tee", variant_label: null, quantity: 2, unit_price: 549, thumbnail_url: null },
  ],
  order_events: [
    { id: 5, status: "shipped", note: null, created_at: "2026-11-08T10:00:00Z" },
    { id: 3, status: "pending", note: "Order placed", created_at: "2026-11-07T10:00:00Z" },
    { id: 4, status: "weird", note: null, created_at: "x" },
  ],
};

test("toTrackedOrder maps a database row and sorts items and events", () => {
  const order = toTrackedOrder(row);
  assert.ok(order);
  assert.equal(order.orderNo, "MSB-1001");
  assert.equal(order.subtotal, 2397);
  assert.deepEqual(order.items.map((i) => i.name), ["Plain Tee", "Sneaker"]);
  assert.deepEqual(order.events.map((e) => e.status), ["pending", "shipped"]);
  assert.equal(order.recipientFirstName, "Rahim");
  assert.equal(order.trackingCode, "PTH123");
});

test("toTrackedOrder never exposes private fields", () => {
  const text = JSON.stringify(toTrackedOrder(row));
  for (const secret of ["SECRET-REF", "rahim@example.com", "01711111111", "House 1", "unit_cost", "900", "Uddin"]) assert.ok(!text.includes(secret), secret);
});

test("toTrackedOrder rejects rows it cannot trust", () => {
  assert.equal(toTrackedOrder(null), null);
  assert.equal(toTrackedOrder({ order_no: "MSB-1", status: "unknown" }), null);
  assert.equal(toTrackedOrder({ status: "pending" }), null);
});

test("normalizeOrderNo accepts the common forms", () => {
  for (const input of ["MSB-1001", "msb-1001", " MSB 1001 ", "MSB1001", "1001"]) assert.equal(normalizeOrderNo(input), "MSB-1001", input);
  for (const input of ["", "MSB-", "MSB-12", "ABC-1001", "1001; drop table", 1001, null]) assert.equal(normalizeOrderNo(input), null, String(input));
});
