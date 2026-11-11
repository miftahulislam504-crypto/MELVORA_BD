import assert from "node:assert/strict";
import { test } from "node:test";
import { cartSubtotal, resolveCartLines, type ProductRow, type VariantRow } from "./cart-resolve";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const P3 = "33333333-3333-4333-8333-333333333333";

const product = (id: string, over: Partial<ProductRow> = {}): ProductRow => ({ id, slug: `p-${id.slice(0, 2)}`, name: `Product ${id.slice(0, 2)}`, thumbnail_url: null, selling_price: 549, compare_at_price: 699, in_stock: true, ...over });
const variant = (id: number, product_id: string, option_name: string | null, option_value: string | null, in_stock = true): VariantRow => ({ id, product_id, option_name, option_value, in_stock });
const line = (productId: string, variantIds: number[] = []) => ({ key: `${productId}:${variantIds.join(",")}`, productId, variantIds });

test("a plain in-stock product is ok", () => {
  const [r] = resolveCartLines([line(P1)], [product(P1)], []);
  assert.equal(r.status, "ok");
  assert.equal(r.unitPrice, 549);
  assert.equal(r.variantLabel, null);
});

test("a product that is missing, out of stock or without a price cannot be ordered", () => {
  const out = resolveCartLines([line(P1), line(P2), line(P3)], [product(P2, { in_stock: false }), product(P3, { selling_price: null })], []);
  assert.deepEqual(out.map((r) => r.status), ["unavailable", "out_of_stock", "unavailable"]);
});

test("every option group needs exactly one chosen, available option", () => {
  const variants = [variant(1, P1, "Size", "M"), variant(2, P1, "Size", "L", false), variant(3, P1, "Colour", "Black")];
  const status = (ids: number[]) => resolveCartLines([line(P1, ids)], [product(P1)], variants)[0].status;
  assert.equal(status([1, 3]), "ok");
  assert.equal(status([1]), "variant_required");
  assert.equal(status([]), "variant_required");
  assert.equal(status([2, 3]), "variant_unavailable");
  assert.equal(status([1, 3, 99]), "variant_unavailable");
});

test("the label lists the chosen options by group name", () => {
  const variants = [variant(1, P1, "Size", "M"), variant(3, P1, "Colour", "Black")];
  const [r] = resolveCartLines([line(P1, [1, 3])], [product(P1)], variants);
  assert.equal(r.variantLabel, "Colour: Black, Size: M");
});

test("variants without a value are ignored, so a product with none needs no choice", () => {
  const [r] = resolveCartLines([line(P1)], [product(P1)], [variant(9, P1, "Size", null)]);
  assert.equal(r.status, "ok");
});

test("cartSubtotal counts only lines that can be ordered", () => {
  const resolved = resolveCartLines([line(P1), line(P2)], [product(P1), product(P2, { in_stock: false })], []);
  const quantities = new Map([[resolved[0].key, 2], [resolved[1].key, 5]]);
  assert.equal(cartSubtotal(resolved, quantities), 1098);
});
