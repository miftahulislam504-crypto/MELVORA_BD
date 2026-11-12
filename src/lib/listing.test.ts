import assert from "node:assert/strict";
import { test } from "node:test";
import { activeFilterCount, buildHref, cleanSearchText, listingParams, parseListingQuery, parseOffset, searchTokens } from "./listing";

test("parseListingQuery applies safe defaults", () => {
  const q = parseListingQuery({});
  assert.deepEqual(q, { page: 1, sort: "newest", category: null, q: "", inStock: false, minPrice: null, maxPrice: null });
});

test("parseListingQuery rejects bad values", () => {
  const q = parseListingQuery({ page: "-4", sort: "hack", category: "Bad Slug!", min: "abc", max: "-5", stock: "yes" });
  assert.equal(q.page, 1);
  assert.equal(q.sort, "newest");
  assert.equal(q.category, null);
  assert.equal(q.minPrice, null);
  assert.equal(q.maxPrice, null);
  assert.equal(q.inStock, false);
});

test("parseListingQuery reads valid values and swaps reversed prices", () => {
  const q = parseListingQuery({ page: "3", sort: "price-asc", category: "mens-fashion", min: "900", max: "300", stock: "1", q: "red shirt" });
  assert.equal(q.page, 3);
  assert.equal(q.sort, "price-asc");
  assert.equal(q.category, "mens-fashion");
  assert.equal(q.minPrice, 300);
  assert.equal(q.maxPrice, 900);
  assert.equal(q.inStock, true);
  assert.equal(q.q, "red shirt");
});

test("parseListingQuery takes the first value of repeated parameters and caps the page", () => {
  assert.equal(parseListingQuery({ page: ["2", "9"] }).page, 2);
  assert.equal(parseListingQuery({ page: "99999" }).page, 500);
});

test("cleanSearchText removes filter and LIKE characters", () => {
  assert.equal(cleanSearchText("a%b_c,d(e)f*g\"h'i"), "a b c d e f g h i");
  assert.equal(cleanSearchText(undefined), "");
  assert.equal(cleanSearchText("x".repeat(200)).length, 60);
});

test("searchTokens limits the number of words", () => {
  assert.deepEqual(searchTokens("  red   cotton shirt "), ["red", "cotton", "shirt"]);
  assert.equal(searchTokens("a b c d e f g").length, 5);
  assert.deepEqual(searchTokens("%%%"), []);
});

test("buildHref leaves out empty values", () => {
  assert.equal(buildHref("/shop", {}), "/shop");
  assert.equal(buildHref("/shop", { q: "", sort: null, stock: false, page: 2 }), "/shop?page=2");
  assert.equal(buildHref("/shop", { stock: true, min: 100 }), "/shop?stock=1&min=100");
  assert.equal(buildHref("/search", { q: "red shirt" }), "/search?q=red+shirt");
});

test("listingParams drops defaults and the fixed category", () => {
  const query = parseListingQuery({ category: "bags", sort: "price-desc", page: "2" });
  const params = listingParams(query, { fixedCategory: true });
  assert.equal(params.category, null);
  assert.equal(params.sort, "price-desc");
  assert.equal(params.page, 2);
  assert.equal(listingParams(query, {}, { page: null }).page, null);
});

test("activeFilterCount ignores search text, sort and page", () => {
  const query = parseListingQuery({ q: "x", sort: "price-asc", page: "2", category: "bags", stock: "1", min: "10" });
  assert.equal(activeFilterCount(query, false), 3);
  assert.equal(activeFilterCount(query, true), 2);
});

test("parseOffset accepts whole numbers and rejects the rest", () => {
  assert.equal(parseOffset("0"), 0);
  assert.equal(parseOffset("22"), 22);
  assert.equal(parseOffset("10000"), 10_000);
  assert.equal(parseOffset("10001"), null);
  assert.equal(parseOffset("-1"), null);
  assert.equal(parseOffset("1.5"), null);
  assert.equal(parseOffset("abc"), null);
  assert.equal(parseOffset(""), null);
  assert.equal(parseOffset(null), null);
});
