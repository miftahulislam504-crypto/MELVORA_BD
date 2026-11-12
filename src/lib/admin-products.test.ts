import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanSearch, parsePage, parseProductListQuery, toAdminProduct, validateProductPatch } from "./admin-products";

test("cleanSearch keeps letters, digits, space, + and - only", () => {
  assert.equal(cleanSearch("  Plain  Tee! "), "Plain Tee");
  assert.equal(cleanSearch("a,b);drop(table)%_"), "a b drop table");
  assert.equal(cleanSearch("শার্ট 42"), "শার্ট 42");
  assert.equal(cleanSearch("x".repeat(100)).length, 40);
  assert.equal(cleanSearch(5), "");
});

test("parsePage and the list query are forgiving", () => {
  assert.equal(parsePage("3"), 3);
  for (const bad of [null, "", "0", "-2", "x", "1.5"]) assert.equal(parsePage(bad as string | null), 1);
  assert.equal(parsePage("99999"), 500);
  const q = parseProductListQuery(new URLSearchParams("filter=hidden&q=Tee&page=2"));
  assert.deepEqual(q, { filter: "hidden", q: "Tee", page: 2 });
  assert.equal(parseProductListQuery(new URLSearchParams("filter=bogus")).filter, "all");
});

test("toAdminProduct maps a row and rejects a broken one", () => {
  const p = toAdminProduct({ id: "u1", slug: "tee", name: "Tee", cost_price: "400.00", selling_price: 549, in_stock: false, is_visible: false, hidden_reason: "auto_out_of_stock", out_of_stock_since: "2026-11-01T00:00:00Z" });
  assert.equal(p?.costPrice, 400);
  assert.equal(p?.hiddenReason, "auto_out_of_stock");
  assert.equal(p?.isFeatured, false);
  assert.equal(toAdminProduct({ slug: "x" }), null);
  assert.equal(toAdminProduct({ id: "u", slug: "s", hidden_reason: "weird" })?.hiddenReason, null);
});

test("hiding a product by hand is remembered as manual; showing clears it", () => {
  assert.deepEqual(validateProductPatch({ isVisible: false }), { ok: true, update: { is_visible: false, hidden_reason: "manual" } });
  assert.deepEqual(validateProductPatch({ isVisible: true }), { ok: true, update: { is_visible: true, hidden_reason: null } });
  assert.deepEqual(validateProductPatch({ isFeatured: true }), { ok: true, update: { is_featured: true } });
  for (const bad of [{}, { isVisible: "yes" }, { isFeatured: 1 }, null, "x"]) assert.ok(!validateProductPatch(bad).ok);
});

test("validateProductPatch: flash deal, best seller and rating", () => {
  assert.deepEqual(validateProductPatch({ isFlashDeal: true }), { ok: true, update: { is_flash_deal: true } });
  assert.deepEqual(validateProductPatch({ isBestSeller: false }), { ok: true, update: { is_best_seller: false } });
  assert.deepEqual(validateProductPatch({ ratingAvg: 4.76, ratingCount: 120 }), { ok: true, update: { rating_avg: 4.8, rating_count: 120 } });
  assert.deepEqual(validateProductPatch({ ratingAvg: null, ratingCount: null }), { ok: true, update: { rating_avg: null, rating_count: null } });
  for (const bad of [{ isFlashDeal: "yes" }, { ratingAvg: 6, ratingCount: 1 }, { ratingAvg: 4 }, { ratingAvg: 4, ratingCount: 1.5 }, { ratingAvg: 4, ratingCount: -1 }, { ratingCount: 5 }]) assert.ok(!validateProductPatch(bad).ok, JSON.stringify(bad));
});
