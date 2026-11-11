import assert from "node:assert/strict";
import { test } from "node:test";
import { buildOrderAlert } from "./order-alert";

const notice = {
  orderId: "o1",
  orderNo: "MSB-1001",
  total: 2457,
  customer: { name: "Rahim Uddin", phone: "01712345678", email: null, district: "Dhaka", division: "Dhaka", area: "Mirpur", address: "House 4, Road 2", notes: "Call first" },
};

test("the alert has everything needed to follow up the order", () => {
  const text = buildOrderAlert(notice, [
    { name: "Plain Tee", variantLabel: null, quantity: 2, unitPrice: 549 },
    { name: "Sneaker", variantLabel: "Size: 42", quantity: 1, unitPrice: 1299 },
  ]);
  for (const part of ["MSB-1001", "৳2,457", "Rahim Uddin", "01712345678", "Mirpur, Dhaka", "House 4, Road 2", "2 × Plain Tee (৳549)", "1 × Sneaker — Size: 42 (৳1,299)", "Note: Call first"]) {
    assert.ok(text.includes(part), part);
  }
});

test("the alert links to the order in the admin panel when given the address", () => {
  const text = buildOrderAlert(notice, [], "https://shop.example/admin/orders/MSB-1001");
  assert.ok(text.endsWith("Open in admin: https://shop.example/admin/orders/MSB-1001"));
  assert.ok(!buildOrderAlert(notice, []).includes("Open in admin"));
});

test("the alert stays within Telegram's message limit", () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ name: `Item ${i} ${"x".repeat(300)}`, variantLabel: null, quantity: 1, unitPrice: 100 }));
  assert.ok(buildOrderAlert(notice, items).length <= 3500);
});

test("an order with warning signs says so right under the total", () => {
  const text = buildOrderAlert({ orderId: "1", orderNo: "MSB-1002", total: 609, customer: { name: "Rahim", phone: "01712345678", email: "", division: "Dhaka", district: "Dhaka", area: "Mirpur", address: "House 4", notes: "" }, riskFlags: ["past_cancelled", "address_shared"] }, []);
  const lines = text.split("\n");
  assert.equal(lines[2], "CHECK BEFORE CONFIRMING:");
  assert.match(lines[3], /cancelled or returned/);
  assert.match(lines[4], /other phone numbers/);
  assert.equal(lines[5], "");
});

test("an order without warning signs has no check lines", () => {
  const text = buildOrderAlert({ orderId: "1", orderNo: "MSB-1002", total: 609, customer: { name: "Rahim", phone: "01712345678", email: "", division: "Dhaka", district: "Dhaka", area: "Mirpur", address: "House 4", notes: "" }, riskFlags: [] }, []);
  assert.doesNotMatch(text, /CHECK BEFORE/);
});
