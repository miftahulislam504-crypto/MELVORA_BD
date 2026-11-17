import assert from "node:assert/strict";
import { test } from "node:test";
import { contentPercent, parseStats, profitPercent, rangeBounds, toContentCounts } from "./admin-stats";

test("ranges start at midnight Bangladesh time (UTC+6)", () => {
  const now = new Date("2026-11-08T20:30:00Z"); // 02:30 on 9 Nov in Dhaka
  assert.equal(rangeBounds("today", now).from, "2026-11-08T18:00:00.000Z");
  assert.equal(rangeBounds("7d", now).from, "2026-11-02T18:00:00.000Z");
  assert.equal(rangeBounds("30d", now).from, "2026-10-10T18:00:00.000Z");
  assert.deepEqual(rangeBounds("all", now), { from: null, to: null });
  const noon = new Date("2026-11-08T06:00:00Z"); // noon in Dhaka, same day
  assert.equal(rangeBounds("today", noon).from, "2026-11-07T18:00:00.000Z");
});

test("parseStats turns the database result into numbers and zeros for what is missing", () => {
  const s = parseStats({ placed: 5, by_status: { pending: 2, delivered: 1, bogus: 9 }, buckets: { realized: { orders: 1, revenue: "1060.00", margin: 400, delivery_fees: 60, fulfillment_cost: 50, profit: 410, missing_cost_orders: 0 } }, open_now: { shipped: 1 } });
  assert.equal(s.placed, 5);
  assert.deepEqual(s.byStatus, { pending: 2, delivered: 1 });
  assert.equal(s.realized.revenue, 1060);
  assert.equal(s.realized.profit, 410);
  assert.equal(s.expected.orders, 0);
  assert.equal(s.lost.profit, 0);
  assert.deepEqual(s.openNow, { shipped: 1 });
  assert.equal(parseStats(null).placed, 0);
});

test("profitPercent is a share of revenue, or null without revenue", () => {
  const b = { orders: 1, revenue: 1060, margin: 400, deliveryFees: 60, fulfillmentCost: 50, profit: 410, missingCostOrders: 0 };
  assert.equal(profitPercent(b), 39);
  assert.equal(profitPercent({ ...b, revenue: 0 }), null);
});

test("toContentCounts keeps the numbers consistent and contentPercent rounds down", () => {
  assert.deepEqual(toContentCounts(100, 40, 5), { total: 100, done: 40, remaining: 60, stuck: 5 });
  // done can never be above the total, and stuck is part of remaining
  assert.deepEqual(toContentCounts(10, 12, 3), { total: 10, done: 10, remaining: 0, stuck: 0 });
  assert.deepEqual(toContentCounts(-1, -1, -1), { total: 0, done: 0, remaining: 0, stuck: 0 });
  assert.equal(contentPercent(toContentCounts(3, 2, 0)), 66);
  assert.equal(contentPercent(toContentCounts(0, 0, 0)), 0);
});
