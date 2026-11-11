import assert from "node:assert/strict";
import { test } from "node:test";
import { hoodie, liveCharger } from "./fixtures";
import { categoryIdFromName, normalizeProduct } from "./normalize";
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
  assert.equal(p.candidateSlug, "men-s-winter-hoodie-3002".replace("men-s", "mens"));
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

test("live feed shape: images, named variants, category by name, price and stock status", () => {
  const n = normalizeProduct({ ...liveCharger })!;
  assert.equal(n.imagePaths.length, 2);
  assert.match(n.imagePaths[0], /^https:\/\/mohasagor\.com\.bd\//);
  assert.equal(n.supplierCategoryId, categoryIdFromName("Gadgets & Electronics"));
  assert.equal(categoryIdFromName(" gadgets & electronics "), n.supplierCategoryId);
  const p = prepareProduct(n, { ...base, categoryIds: new Map([[n.supplierCategoryId!, 7]]) });
  assert.equal(p.row.category_id, 7);
  assert.equal(p.imagePaths.length, 2);
  assert.deepEqual(p.variants.map((v) => [v.option_name, v.option_value]), [["Color", "White"], ["Color", "Blue"]]);
  assert.deepEqual(p.unmappedVariantIds, []);
  assert.equal(p.row.cost_price, 490);
  assert.equal(p.row.suggested_price, 690);
  assert.equal(p.row.selling_price, 679);
  assert.equal(p.row.in_stock, true, "stock_status available wins over stock 0");
  assert.equal(p.row.is_discontinued, false);
  assert.equal(p.candidateSlug.startsWith("x01-full-charge-separator"), true);
  assert.ok(!p.candidateSlug.includes("hoodie"));
});

test("live feed: inactive text status is discontinued, out_of_stock status is out of stock", () => {
  const n = normalizeProduct({ ...liveCharger, status: "inactive", stock_status: "out_of_stock", stock: 9 })!;
  const p = prepareProduct(n, base);
  assert.equal(p.row.is_discontinued, true);
  assert.equal(p.row.in_stock, false);
});
