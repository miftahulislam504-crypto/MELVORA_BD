import assert from "node:assert/strict";
import { test } from "node:test";
import { hoodie } from "./fixtures";
import { normalizeProduct } from "./normalize";
import { prepareProduct, type PrepareContext } from "./prepare";
import { DEFAULT_POLICY } from "./pricing";

const base: PrepareContext = {
  categoryIds: new Map([[1, 10]]),
  rules: new Map(),
  variantLabels: { "2": { name: "Size", value: "M" } },
  activeStatuses: null,
  maxImages: 4,
  policy: DEFAULT_POLICY,
};
const product = () => normalizeProduct({ ...hoodie })!;

test("prepares a database-ready product", () => {
  const p = prepareProduct(product(), base);
  assert.equal(p.row.category_id, 10);
  assert.equal(p.row.selling_price, 739);
  assert.ok(p.row.compare_at_price !== null && p.row.compare_at_price >= 909 && p.row.compare_at_price <= 979 && p.row.compare_at_price % 10 === 9);
  assert.equal(p.row.cost_price, 420);
  assert.equal(p.candidateSlug, "mens-winter-hoodie-3002");
  assert.equal(p.variants[0].option_value, "M");
  assert.equal(p.variants[1].option_value, null);
  assert.deepEqual(p.unmappedVariantIds, [3]);
  assert.match(p.row.description_html ?? "", /<li>fabric: Cotton\+fleece/);
});

test("hash is stable and changes when data changes", () => {
  const a = prepareProduct(product(), base).hash;
  assert.equal(prepareProduct(product(), base).hash, a);
  const withLabel = { ...base, variantLabels: { ...base.variantLabels, "3": { name: "Size", value: "L" } } };
  assert.notEqual(prepareProduct(product(), withLabel).hash, a);
  const withRule = { ...base, rules: new Map([[0, { markupPercent: 35, minMarginAmount: 60, roundingStep: 10 }]]) };
  assert.notEqual(prepareProduct(product(), withRule).hash, a);
});

test("inactive supplier status marks the product discontinued", () => {
  const p = prepareProduct(product(), { ...base, activeStatuses: new Set([1]) });
  assert.equal(p.row.is_discontinued, true);
  assert.equal(prepareProduct(product(), { ...base, activeStatuses: new Set([3]) }).row.is_discontinued, false);
});

test("limits images and derives stock from a quantity field", () => {
  const n = normalizeProduct({ ...hoodie, stock: 0, product_image: ["1.jpg", "2.jpg", "3.jpg"] })!;
  const p = prepareProduct(n, { ...base, maxImages: 2 });
  assert.deepEqual(p.imagePaths, ["1.jpg", "2.jpg"]);
  assert.equal(p.row.in_stock, false);
});

test("falls back to a name-based slug and strips unsafe html", () => {
  const n = normalizeProduct({ id: 9, name: "Cotton Shirt", product_code: "A-1", details: "<p>Soft</p><script>alert(1)</script>" })!;
  const p = prepareProduct(n, base);
  assert.equal(p.candidateSlug, "cotton-shirt-a-1");
  assert.equal(p.row.description_html, "<p>Soft</p>");
});
