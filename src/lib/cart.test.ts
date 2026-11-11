import assert from "node:assert/strict";
import { test } from "node:test";
import { addLine, cartCount, lineKey, MAX_CART_LINES, MAX_LINE_QUANTITY, normalizeVariantIds, parseCartItems, parseStoredCart, removeLine, serializeCart, setQuantity } from "./cart";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

test("lineKey does not depend on the order of options", () => {
  assert.equal(lineKey(A, [3, 1]), lineKey(A, [1, 3]));
  assert.notEqual(lineKey(A, [1]), lineKey(A, [2]));
  assert.notEqual(lineKey(A, []), lineKey(B, []));
});

test("normalizeVariantIds sorts, removes repeats and rejects bad values", () => {
  assert.deepEqual(normalizeVariantIds([5, 2, 5]), [2, 5]);
  assert.deepEqual(normalizeVariantIds(undefined), []);
  assert.equal(normalizeVariantIds([0]), null);
  assert.equal(normalizeVariantIds([1.5]), null);
  assert.equal(normalizeVariantIds(["1"]), null);
  assert.equal(normalizeVariantIds([1, 2, 3, 4, 5, 6, 7]), null);
});

test("addLine adds, increases and caps the quantity", () => {
  let r = addLine([], { productId: A, variantIds: [], quantity: 2 });
  assert.equal(r.outcome, "added");
  r = addLine(r.lines, { productId: A, variantIds: [], quantity: 3 });
  assert.equal(r.outcome, "increased");
  assert.equal(r.lines[0].quantity, 5);
  r = addLine(r.lines, { productId: A, variantIds: [], quantity: 9 });
  assert.equal(r.outcome, "capped");
  assert.equal(r.lines[0].quantity, MAX_LINE_QUANTITY);
  r = addLine(r.lines, { productId: A, variantIds: [7], quantity: 1 });
  assert.equal(r.outcome, "added");
  assert.equal(r.lines.length, 2);
});

test("addLine refuses a new line when the cart is full, and bad input", () => {
  let lines = [] as ReturnType<typeof addLine>["lines"];
  for (let i = 1; i <= MAX_CART_LINES; i++) lines = addLine(lines, { productId: A, variantIds: [i], quantity: 1 }).lines;
  assert.equal(lines.length, MAX_CART_LINES);
  assert.equal(addLine(lines, { productId: B, variantIds: [], quantity: 1 }).outcome, "full");
  assert.equal(addLine([], { productId: "not-a-uuid", variantIds: [], quantity: 1 }).outcome, "full");
  assert.equal(addLine([], { productId: A, variantIds: [], quantity: 0 }).lines.length, 0);
});

test("setQuantity clamps, and a quantity below 1 removes the line", () => {
  const lines = addLine([], { productId: A, variantIds: [], quantity: 2 }).lines;
  const key = lines[0].key;
  assert.equal(setQuantity(lines, key, 4)[0].quantity, 4);
  assert.equal(setQuantity(lines, key, 99)[0].quantity, MAX_LINE_QUANTITY);
  assert.equal(setQuantity(lines, key, 0).length, 0);
  assert.equal(setQuantity(lines, key, Number.NaN).length, 0);
  assert.equal(removeLine(lines, key).length, 0);
  assert.equal(cartCount([...lines, ...addLine([], { productId: B, variantIds: [], quantity: 3 }).lines]), 5);
});

test("parseStoredCart drops broken lines and survives garbage", () => {
  const raw = JSON.stringify([{ productId: A, variantIds: [1], quantity: 2 }, { productId: "x", quantity: 1 }, { productId: B, quantity: 99 }, 7, null]);
  const lines = parseStoredCart(raw);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].productId, A);
  assert.deepEqual(parseStoredCart("not json"), []);
  assert.deepEqual(parseStoredCart("{}"), []);
  assert.deepEqual(parseStoredCart(null), []);
});

test("serializeCart and parseStoredCart round-trip", () => {
  const lines = addLine(addLine([], { productId: A, variantIds: [2, 1], quantity: 2 }).lines, { productId: B, variantIds: [], quantity: 1 }).lines;
  assert.deepEqual(parseStoredCart(serializeCart(lines)), lines);
});

test("parseCartItems is strict, and merges the same product and options", () => {
  assert.equal(parseCartItems([]), null);
  assert.equal(parseCartItems("x"), null);
  assert.equal(parseCartItems([{ productId: A, variantIds: [], quantity: 1 }, { productId: "bad", quantity: 1 }]), null);
  assert.equal(parseCartItems(Array.from({ length: MAX_CART_LINES + 1 }, (_, i) => ({ productId: A, variantIds: [i + 1], quantity: 1 }))), null);
  const merged = parseCartItems([{ productId: A, variantIds: [1], quantity: 4 }, { productId: A.toUpperCase(), variantIds: [1], quantity: 9 }]);
  assert.equal(merged?.length, 1);
  assert.equal(merged?.[0].quantity, MAX_LINE_QUANTITY);
});
