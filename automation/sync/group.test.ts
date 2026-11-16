import assert from "node:assert/strict";
import { test } from "node:test";
import { groupSimilar, nameStem, similarity, MAX_GROUP_SIZE } from "./group";

const item = (id: number, name: string, extra: Partial<{ categoryId: number | null; sellingPrice: number | null; costPrice: number | null }> = {}) => ({
  supplierProductId: id,
  name,
  categoryId: 5 as number | null,
  sellingPrice: 289 as number | null,
  costPrice: 200 as number | null,
  ...extra,
});

test("the stem drops numbers, colours and design words", () => {
  assert.deepEqual(nameStem("Men's Cotton Panjabi - Design 12 (Black)"), ["cotton", "men", "panjabi"]);
  assert.deepEqual(nameStem("Men's Cotton Panjabi Design 7 White"), ["cotton", "men", "panjabi"]);
  assert.deepEqual(nameStem("মেয়েদের থ্রি পিস ডিজাইন ১২ কালার নীল"), ["থ্রি", "মেয়েদের"]);
  assert.deepEqual(nameStem("Phone Case 2pcs"), ["case", "phone"]);
});

test("similarity: identical stems 1, no overlap 0, empty 0", () => {
  assert.equal(similarity(["a1", "b2"], ["a1", "b2"]), 1);
  assert.equal(similarity(["aa"], ["bb"]), 0);
  assert.equal(similarity([], []), 0);
});

test("same name, same price, same category are grouped; the key names the oldest product", () => {
  const keys = groupSimilar([item(30, "Cotton Panjabi Design 3"), item(10, "Cotton Panjabi Design 1"), item(20, "Cotton Panjabi Design 2 Blue")]);
  assert.equal(keys.size, 3);
  assert.equal(new Set(keys.values()).size, 1);
  assert.equal(keys.get(10), "db5-10");
});

test("a different price, cost or category keeps products apart", () => {
  const keys = groupSimilar([
    item(1, "Cotton Panjabi Design 1"),
    item(2, "Cotton Panjabi Design 2", { sellingPrice: 299 }),
    item(3, "Cotton Panjabi Design 3", { costPrice: 210 }),
    item(4, "Cotton Panjabi Design 4", { categoryId: 6 }),
  ]);
  assert.equal(keys.size, 0);
});

test("different products at one price are not grouped", () => {
  const keys = groupSimilar([item(1, "Cotton Panjabi Design 1"), item(2, "Leather Wallet Black"), item(3, "Stainless Steel Water Bottle")]);
  assert.equal(keys.size, 0);
});

test("a product with no price, or a name that says nothing, is never grouped", () => {
  const keys = groupSimilar([item(1, "Cotton Panjabi", { sellingPrice: null }), item(2, "Cotton Panjabi", { sellingPrice: null }), item(3, "12 Design 5"), item(4, "Design 6 12")]);
  assert.equal(keys.size, 0);
});

test("two separate groups can share a price bucket", () => {
  const keys = groupSimilar([item(1, "Cotton Panjabi Design 1"), item(2, "Cotton Panjabi Design 2"), item(3, "Leather Wallet Brown"), item(4, "Leather Wallet Black")]);
  assert.equal(keys.get(1), keys.get(2));
  assert.equal(keys.get(3), keys.get(4));
  assert.notEqual(keys.get(1), keys.get(3));
});

test("no chains: A~B and B~C do not pull A and C together", () => {
  // stems: A {x y z w}, B {x y z w v} (0.8 with A), C {y z w v u} (0.67 with B, 0.5 with A)
  const keys = groupSimilar([item(1, "xx yy zz ww"), item(2, "xx yy zz ww vv"), item(3, "yy zz ww vv uu")]);
  assert.equal(keys.get(1), keys.get(2));
  assert.equal(keys.has(3), false);
});

test("a group never grows past the size limit", () => {
  const many = Array.from({ length: MAX_GROUP_SIZE + 5 }, (_, i) => item(i + 1, `Cotton Panjabi Design ${i + 1}`));
  const keys = groupSimilar(many);
  const sizes = new Map<string, number>();
  for (const key of keys.values()) sizes.set(key, (sizes.get(key) ?? 0) + 1);
  assert.ok([...sizes.values()].every((n) => n <= MAX_GROUP_SIZE));
});

test("the result does not depend on the order of the feed", () => {
  const list = [item(3, "Cotton Panjabi Design 3"), item(1, "Cotton Panjabi Design 1"), item(2, "Cotton Panjabi Design 2")];
  assert.deepEqual([...groupSimilar(list).entries()].sort(), [...groupSimilar([...list].reverse()).entries()].sort());
});
