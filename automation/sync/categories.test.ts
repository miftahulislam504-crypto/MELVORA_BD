import assert from "node:assert/strict";
import { test } from "node:test";
import { planCategories, type CategoryRow } from "./categories";

const row = (over: Partial<CategoryRow> & { id: number }): CategoryRow => ({ supplier_id: 1, supplier_category_id: null, name: "x", slug: "x", is_visible: true, ...over });

test("a named category is added visible with a clean slug", () => {
  const plan = planCategories([], 2, [5], { "5": "Blouse" });
  assert.deepEqual(plan.writes, [{ supplier_id: 2, supplier_category_id: 5, name: "Blouse", slug: "blouse", is_visible: true }]);
});

test("an unnamed category is added hidden, labelled with the feed's own name", () => {
  const plan = planCategories([], 2, [5, 6], {}, new Map([[5, "Blouse"]]));
  assert.equal(plan.writes[0].is_visible, false);
  assert.equal(plan.writes[0].name, "Blouse");
  assert.equal(plan.writes[1].name, "Category 6");
  assert.equal(plan.writes[1].is_visible, false);
});

test("a category that is already right is left alone", () => {
  const rows = [row({ id: 10, supplier_id: 2, supplier_category_id: 5, name: "Blouse", slug: "blouse" })];
  assert.deepEqual(planCategories(rows, 2, [5], { "5": "Blouse" }), { writes: [], linked: new Map() });
  assert.deepEqual(planCategories(rows, 2, [5], {}), { writes: [], linked: new Map() });
});

test("two suppliers naming a category the same share one shop category", () => {
  const rows = [row({ id: 3, supplier_id: 1, supplier_category_id: 134510180, name: "Women's Fashion", slug: "womens-fashion" })];
  const plan = planCategories(rows, 2, [7], { "7": "women's fashion" });
  assert.deepEqual(plan.writes, []);
  assert.equal(plan.linked.get(7), 3);
});

test("the same id in two suppliers is two different categories", () => {
  const rows = [row({ id: 3, supplier_id: 1, supplier_category_id: 5, name: "Men's Fashion", slug: "mens-fashion" })];
  const plan = planCategories(rows, 2, [5], { "5": "Blouse" });
  assert.equal(plan.writes.length, 1);
  assert.equal(plan.writes[0].supplier_id, 2);
  assert.equal(plan.linked.size, 0);
});

test("renaming a visible category in the config renames it, and a hidden placeholder that gets a shared name is linked", () => {
  const rows = [
    row({ id: 10, supplier_id: 2, supplier_category_id: 5, name: "Blouse", slug: "blouse" }),
    row({ id: 11, supplier_id: 2, supplier_category_id: 6, name: "Category 6", slug: "category-6", is_visible: false }),
    row({ id: 3, supplier_id: 1, supplier_category_id: 1, name: "Kids Zone", slug: "kids-zone" }),
  ];
  const plan = planCategories(rows, 2, [5, 6], { "5": "Blouses", "6": "Kids Zone" });
  assert.deepEqual(plan.writes.map((w) => [w.supplier_category_id, w.name, w.slug]), [[5, "Blouses", "blouse"]]);
  assert.equal(plan.linked.get(6), 3);
});

test("a slug already taken gets the id added", () => {
  const rows = [row({ id: 3, supplier_id: 1, supplier_category_id: 1, name: "Winter", slug: "winter", is_visible: false })];
  const plan = planCategories(rows, 2, [8], { "8": "Winter" });
  assert.equal(plan.writes[0].slug, "winter-8");
});
