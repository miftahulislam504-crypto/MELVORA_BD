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

// ---- DropbazarBD tiered margin rule ----------------------------------------------------------------------------------
import { computeDropbazarPricing, DROPBAZAR_COMPARE_AT_MAX_PERCENT, DROPBAZAR_COMPARE_AT_MIN_PERCENT, DROPBAZAR_TIERS, MIN_MARGIN_PERCENT, targetMarginPercent } from "./pricing";

const NO_COMPARE = { ...DEFAULT_POLICY, showCompareAt: false };
const dropbazar = (cost: number | null, suggested: number | null, policy = NO_COMPARE) => computeDropbazarPricing({ cost, suggested }, null, policy);
const marginOf = (cost: number, sellingPrice: number | null) => ((sellingPrice! - cost) / cost) * 100;

test("dropbazar: the margin we aim for follows the supplier's own margin", () => {
  // Every percent stays inside the tier's range, and across many products the whole range gets used.
  const check = (suggestedMargin: number, min: number, max: number) => {
    const seen = new Set<number>();
    for (let cost = 100; cost < 1500; cost++) seen.add(targetMarginPercent(cost, cost * (1 + suggestedMargin / 100))!);
    assert.ok(Math.min(...seen) >= min && Math.max(...seen) <= max, `${suggestedMargin}%: ${[...seen].sort().join(",")}`);
    if (max > min) assert.ok(seen.size > 1, `${suggestedMargin}%: every product got the same percent`);
    if (max === min) assert.deepEqual([...seen], [min]);
  };
  check(70, 50, 55);
  check(95, 50, 55); // 70 or more
  check(65, 45, 50);
  check(55, 35, 45);
  check(45, 30, 35);
  check(35, 30, 30);
});

test("dropbazar: tier edges (69, 60, 59, 50, 49, 40, 39, 31, 30)", () => {
  const percent = (m: number) => targetMarginPercent(200, 200 * (1 + m / 100))!;
  assert.ok(percent(69) >= 45 && percent(69) <= 50);
  assert.ok(percent(60) >= 45 && percent(60) <= 50);
  assert.ok(percent(59) >= 35 && percent(59) <= 45);
  assert.ok(percent(50) >= 35 && percent(50) <= 45);
  assert.ok(percent(49) >= 30 && percent(49) <= 35);
  assert.ok(percent(40) >= 30 && percent(40) <= 35);
  assert.equal(percent(39), 30);
  assert.equal(percent(31), 30);
  assert.equal(percent(30), 30);
  assert.equal(DROPBAZAR_TIERS.length, 5);
});

test("dropbazar: a supplier margin below 30 percent is left exactly as it was (the shop-wide rule)", () => {
  for (const margin of [20, 22, 28, 29, 29.9]) {
    for (const cost of [60, 100, 137, 250, 400]) {
      const suggested = Math.floor(cost * (1 + margin / 100)); // whole taka, never rounded up past the margin being tested
      assert.equal(targetMarginPercent(cost, suggested), null, `cost ${cost}, margin ${margin}`);
      assert.deepEqual(dropbazar(cost, suggested), computePricing({ id: 123, cost, suggested }, null, NO_COMPARE), `cost ${cost}, suggested ${suggested}`);
    }
  }
  // no suggested price, or none above cost, is "as before" too
  assert.deepEqual(dropbazar(100, null), computePricing({ id: 1, cost: 100, suggested: null }, null, NO_COMPARE));
  assert.deepEqual(dropbazar(100, 90), computePricing({ id: 1, cost: 100, suggested: 90 }, null, NO_COMPARE));
  // and an admin pricing rule still applies to them, as before
  const rule = { markupPercent: 40, minMarginAmount: 10, roundingStep: 10 };
  assert.deepEqual(computeDropbazarPricing({ cost: 100, suggested: 125 }, rule, NO_COMPARE), computePricing({ id: 1, cost: 100, suggested: 125 }, rule, NO_COMPARE));
});

test("dropbazar: a product on the tier rule is never sold below 30 percent", () => {
  for (const margin of [30, 31, 39, 40, 49, 50, 59, 60, 69, 70, 99, 250]) {
    for (const cost of [10, 55, 100, 137, 250, 999.5]) {
      const p = dropbazar(cost, cost * (1 + margin / 100));
      assert.ok(marginOf(cost, p.sellingPrice) >= MIN_MARGIN_PERCENT - 1e-9, `cost ${cost}, margin ${margin}: ${p.sellingPrice}`);
    }
  }
});

test("dropbazar: the price ends in 9 and is rounded UP (177 -> 179)", () => {
  // cost 136.15, supplier margin 35 percent -> 30 percent -> 177.0 -> 179
  assert.equal(dropbazar(136.15, 136.15 * 1.35).sellingPrice, 179);
  // cost 100, supplier margin 35 percent -> 30 percent -> 130 -> 139 (129 would be below 30 percent)
  assert.equal(dropbazar(100, 135).sellingPrice, 139);
  // an exact end-9 price stays: cost 130 x 1.30 = 169
  assert.equal(dropbazar(130, 130 * 1.35).sellingPrice, 169);
  for (let cost = 20; cost < 900; cost += 13) {
    for (const factor of [1.35, 1.45, 1.55, 1.65, 1.8]) {
      const price = dropbazar(cost, cost * factor).sellingPrice;
      assert.equal(price! % 10, 9, `cost ${cost}, factor ${factor}: ${price}`);
    }
  }
});

test("dropbazar: a supplier margin of 70 percent or more gives about 50-55 percent, and the 9 only moves it up", () => {
  const cost = 1000; // no rounding noise worth speaking of
  const m = marginOf(cost, dropbazar(cost, 1750).sellingPrice);
  assert.ok(m >= 50 && m < 56, `margin ${m}`);
});

test("dropbazar: same cost and same suggested price always give the same selling and struck-through price", () => {
  assert.deepEqual(computeDropbazarPricing({ cost: 240, suggested: 400 }, null), computeDropbazarPricing({ cost: 240, suggested: 400 }, null));
  // and it does not depend on any product id: the function has none
  assert.equal(computeDropbazarPricing.length >= 2, true);
});

test("dropbazar: the struck-through price is 30-60 percent above the selling price and ends in 9", () => {
  const seen = new Set<number>();
  for (let cost = 100; cost < 700; cost += 3) {
    const p = computeDropbazarPricing({ cost, suggested: cost * 1.8 }, null); // tier rule, default policy shows a struck-through price
    assert.ok(p.sellingPrice !== null && p.compareAtPrice !== null && p.compareAtPrice > p.sellingPrice);
    assert.equal(p.compareAtPrice! % 10, 9);
    const extra = ((p.compareAtPrice! - p.sellingPrice!) / p.sellingPrice!) * 100;
    // rounding up to a 9 can add a few percent on very cheap products
    assert.ok(extra >= DROPBAZAR_COMPARE_AT_MIN_PERCENT - 1e-9 && extra <= DROPBAZAR_COMPARE_AT_MAX_PERCENT + 10 / p.sellingPrice! * 100, `cost ${cost}: ${extra}`);
    seen.add(Math.round(extra / 5));
  }
  assert.ok(seen.size > 3, "the percent should vary from product to product");
});

test("dropbazar: products below 30 percent also get a 30-60 percent struck-through price (above the base price)", () => {
  const p = computeDropbazarPricing({ cost: 200, suggested: 250 }, null); // 25 percent supplier margin: shop-wide rule for the price
  assert.equal(p.sellingPrice, computePricing({ id: 1, cost: 200, suggested: 250 }, null, NO_COMPARE).sellingPrice);
  const extra = ((p.compareAtPrice! - 250) / 250) * 100; // above the base price (the suggested price)
  assert.ok(extra >= 30 - 1e-9 && extra <= 60 + 4, `extra ${extra}`);
});

test("dropbazar: switching the struck-through price off in the policy still works; no cost and no suggested price means no price", () => {
  assert.equal(computeDropbazarPricing({ cost: 200, suggested: 340 }, null, NO_COMPARE).compareAtPrice, null);
  assert.deepEqual(computeDropbazarPricing({ cost: null, suggested: null }, null), { sellingPrice: null, compareAtPrice: null, fixedBelowCost: false });
  // no cost but a suggested price: as before (the supplier's price)
  assert.deepEqual(computeDropbazarPricing({ cost: null, suggested: 340 }, null, NO_COMPARE), computePricing({ id: 1, cost: null, suggested: 340 }, null, NO_COMPARE));
});
