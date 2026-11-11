import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDigest } from "./digest";

const none = { hidden: 0, shown: 0, days: 3 };
const delayed = { orderNo: "MSB-1001", status: "pending" as const, customerName: "Rahim", total: 2457, hours: 14.2, limitHours: 12 };

test("nothing to report means no message", () => {
  assert.equal(buildDigest({ delayed: [], unavailable: [], stock: none, adminUrl: "https://shop.example/admin" }), null);
});

test("a late order is described with how long and the limit", () => {
  const text = buildDigest({ delayed: [delayed], unavailable: [], stock: none, adminUrl: "https://shop.example/admin" });
  assert.ok(text?.includes("MSB-1001 · Rahim · ৳2,457 · New for 14 h (limit 12 h)"));
  assert.ok(text?.endsWith("Open admin: https://shop.example/admin"));
  assert.ok(!text?.includes("out of stock in open orders"));
});

test("unavailable items and the stock rule are included", () => {
  const text = buildDigest({ delayed: [], unavailable: [{ orderNo: "MSB-1003", status: "confirmed", items: ["Plain Tee", "Sneaker"] }], stock: { hidden: 2, shown: 1, days: 3 }, adminUrl: "https://x/admin" });
  assert.ok(text?.includes("MSB-1003 · Plain Tee, Sneaker"));
  assert.ok(text?.includes("hid 2 products that stayed out of stock for 3+ days; showed 1 again, back in stock."));
  assert.ok(buildDigest({ delayed: [], unavailable: [], stock: { hidden: 1, shown: 0, days: 0 }, adminUrl: "x" })?.includes("hid 1 product that stayed out of stock."));
});

test("a long list is shortened and the message fits Telegram", () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ ...delayed, orderNo: `MSB-${1000 + i}`, customerName: "N".repeat(60) }));
  const text = buildDigest({ delayed: many, unavailable: [], stock: none, adminUrl: "https://x/admin" }) ?? "";
  assert.ok(text.includes("…and 28 more"));
  assert.ok(text.length <= 3500);
});
