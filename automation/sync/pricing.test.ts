import assert from "node:assert/strict";
import { test } from "node:test";
import { ceilToEndNine, computePricing, DEFAULT_POLICY, floorToEndNine } from "./pricing";

const rule = { markupPercent: 35, minMarginAmount: 60, roundingStep: 10 };

test("rounding helpers always end in 9", () => {
  assert.equal(floorToEndNine(550), 549);
  assert.equal(floorToEndNine(549), 549);
  assert.equal(floorToEndNine(30), 29);
  assert.equal(floorToEndNine(100), 99);
  assert.equal(ceilToEndNine(672), 679);
  assert.equal(ceilToEndNine(679), 679);
  assert.equal(ceilToEndNine(680), 689);
});

test("selling price is the base minus 10, ending in 9", () => {
  const sell = (suggested: number) => computePricing({ id: 1, cost: 1, suggested }, null).sellingPrice;
  assert.equal(sell(560), 549);
  assert.equal(sell(750), 739);
  assert.equal(sell(500), 489);
  assert.equal(sell(160), 149);
});

test("base prices up to 150 get no step-down", () => {
  const sell = (suggested: number) => computePricing({ id: 1, cost: 1, suggested }, null).sellingPrice;
  assert.equal(sell(150), 149);
  assert.equal(sell(140), 139);
  assert.equal(sell(135), 129);
  assert.equal(sell(110), 109);
  assert.equal(sell(60), 59);
});

test("struck-through price is 20-30 percent above the base and ends in 9", () => {
  const lo = ceilToEndNine(560 * 1.2); // 679
  const hi = ceilToEndNine(560 * 1.3); // 729
  const seen = new Set<number>();
  for (let id = 1; id <= 60; id++) {
    const { sellingPrice, compareAtPrice } = computePricing({ id, cost: 300, suggested: 560 }, null);
    assert.equal(sellingPrice, 549);
    assert.ok(compareAtPrice !== null && compareAtPrice >= lo && compareAtPrice <= hi, `id ${id}: ${compareAtPrice}`);
    assert.equal(compareAtPrice % 10, 9);
    seen.add(compareAtPrice);
  }
  assert.ok(seen.size > 1, "different products should get different percentages");
});

test("the struck-through price is stable for the same product", () => {
  const a = computePricing({ id: 14, cost: 420, suggested: 750 }, null);
  const b = computePricing({ id: 14, cost: 420, suggested: 750 }, null);
  assert.deepEqual(a, b);
});

test("can switch the struck-through price off", () => {
  const p = computePricing({ id: 3, cost: 300, suggested: 560 }, null, { ...DEFAULT_POLICY, showCompareAt: false });
  assert.equal(p.compareAtPrice, null);
  assert.equal(p.sellingPrice, 549);
});

test("never sells at or below cost", () => {
  const p = computePricing({ id: 5, cost: 600, suggested: 560 }, null);
  assert.equal(p.fixedBelowCost, true);
  assert.ok(p.sellingPrice !== null && p.sellingPrice > 600);
  assert.equal(p.sellingPrice % 10, 9);
});

test("a pricing rule on cost replaces the supplier price as the base", () => {
  const p = computePricing({ id: 1, cost: 420, suggested: 750 }, rule); // base 570 -> 560 -> 559
  assert.equal(p.sellingPrice, 559);
});

test("falls back to a markup on cost, and handles missing prices", () => {
  assert.equal(computePricing({ id: 1, cost: 420, suggested: null }, null).sellingPrice, 539); // base 550
  assert.equal(computePricing({ id: 1, cost: null, suggested: 560 }, null).sellingPrice, 549);
  assert.equal(computePricing({ id: 1, cost: null, suggested: null }, null).sellingPrice, null);
});
