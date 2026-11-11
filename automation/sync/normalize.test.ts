import assert from "node:assert/strict";
import { test } from "node:test";
import { hoodie } from "./fixtures";
import { normalizeProduct, toNumber } from "./normalize";

test("normalizes the documented sample product", () => {
  const n = normalizeProduct(hoodie);
  assert.ok(n);
  assert.equal(n.supplierProductId, 14);
  assert.equal(n.productCode, "3002");
  assert.equal(n.costPrice, 420);
  assert.equal(n.suggestedPrice, 750);
  assert.equal(n.supplierSlug, "mens-winter-hoodie-3002");
  assert.deepEqual(n.imagePaths, ["images/products/OSbQMeBGe91Qe70rw14pmYENwtgTKYeaK9hcGSRe.jpg"]);
  assert.deepEqual(n.variantIds, [2, 3]);
  assert.equal(n.attributeId, 1);
  assert.equal(n.stockQty, null);
});

test("rejects records without id or name", () => {
  assert.equal(normalizeProduct({ id: 5 }), null);
  assert.equal(normalizeProduct({ name: "x" }), null);
});

test("accepts numbers sent as strings and plain string image lists", () => {
  const n = normalizeProduct({ id: "7", name: "A", sale_price: "1,250", product_image: ["a.jpg", "a.jpg", "b.jpg"], stock: "0" });
  assert.ok(n);
  assert.equal(n.supplierProductId, 7);
  assert.equal(n.costPrice, 1250);
  assert.deepEqual(n.imagePaths, ["a.jpg", "b.jpg"]);
  assert.equal(n.stockQty, 0);
  assert.equal(toNumber("abc"), null);
});
