import assert from "node:assert/strict";
import { test } from "node:test";
import { absoluteUrl, breadcrumbJsonLd, productJsonLd, websiteJsonLd } from "./seo";

test("absoluteUrl keeps absolute urls and resolves paths", () => {
  assert.equal(absoluteUrl("https://cdn.example.com/a.webp"), "https://cdn.example.com/a.webp");
  assert.ok(absoluteUrl("/shop").endsWith("/shop"));
});

test("productJsonLd builds an offer in BDT", () => {
  const ld = productJsonLd({ name: "Shirt", slug: "shirt", productCode: "SH-1", descriptionHtml: "<p>Soft cotton</p>", images: ["https://x.test/a.webp"], price: 549, inStock: true }) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  assert.equal(ld["@type"], "Product");
  assert.equal(ld.sku, "SH-1");
  assert.equal(ld.description, "Soft cotton");
  assert.equal(ld.offers.priceCurrency, "BDT");
  assert.equal(ld.offers.price, "549");
  assert.equal(ld.offers.availability, "https://schema.org/InStock");
  assert.ok(ld.offers.url.endsWith("/product/shirt"));
});

test("productJsonLd leaves out offers without a price and marks sold out items", () => {
  const noPrice = productJsonLd({ name: "A", slug: "a", productCode: null, descriptionHtml: null, images: [], price: null, inStock: true }) as Record<string, unknown>;
  assert.equal("offers" in noPrice, false);
  assert.equal("image" in noPrice, false);
  const sold = productJsonLd({ name: "A", slug: "a", productCode: null, descriptionHtml: null, images: [], price: 99, inStock: false }) as { offers: { availability: string } };
  assert.equal(sold.offers.availability, "https://schema.org/OutOfStock");
});

test("breadcrumb and website structured data", () => {
  const crumbs = breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Shop", path: "/shop" }]);
  assert.equal(crumbs.itemListElement.length, 2);
  assert.equal(crumbs.itemListElement[1].position, 2);
  const site = websiteJsonLd();
  assert.ok(site.potentialAction.target.endsWith("/search?q={search_term_string}"));
});
