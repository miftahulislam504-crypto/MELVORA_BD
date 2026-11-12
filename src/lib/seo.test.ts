import assert from "node:assert/strict";
import { test } from "node:test";
import { absoluteUrl, breadcrumbJsonLd, organizationJsonLd, productJsonLd, transitDays, websiteJsonLd } from "./seo";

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

test("productJsonLd carries brand, shipping and return policy on the offer", () => {
  const ld = productJsonLd({ name: "Shirt", slug: "shirt", productCode: null, descriptionHtml: null, images: [], price: 549, inStock: true }) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  assert.equal(ld.brand["@type"], "Brand");
  assert.equal(ld.offers.shippingDetails.length, 2);
  assert.equal(ld.offers.shippingDetails[0].shippingRate.currency, "BDT");
  assert.equal(ld.offers.shippingDetails[0].shippingDestination.addressCountry, "BD");
  assert.equal(ld.offers.hasMerchantReturnPolicy.applicableCountry, "BD");
  assert.ok(ld.offers.hasMerchantReturnPolicy.merchantReturnLink.endsWith("/returns"));
});

test("transitDays reads a range and ignores text without one", () => {
  assert.deepEqual(transitDays("2 to 4 working days"), { min: 2, max: 4 });
  assert.deepEqual(transitDays("3-7 days"), { min: 3, max: 7 });
  assert.equal(transitDays("a few days"), null);
  assert.equal(transitDays("5 to 2 days"), null);
});

test("organizationJsonLd names the shop and has a logo", () => {
  const org = organizationJsonLd() as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  assert.equal(org["@type"], "Organization");
  assert.ok(org.logo.endsWith("/brand/logo.svg"));
});
