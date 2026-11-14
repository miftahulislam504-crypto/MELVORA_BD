import assert from "node:assert/strict";
import { describe, it } from "node:test";
import sharp from "sharp";
import { SIZE_PX, SIZES } from "../../src/lib/social/types";
import { allowance, extractFeatures, renderCreative, shortName } from "./creative";

const photo = () => sharp({ create: { width: 640, height: 800, channels: 3, background: "#3366aa" } }).png().toBuffer();
const base = { name: "Shirt", price: 549, compareAtPrice: null, discountPercent: null, siteHost: "" };

describe("renderCreative", () => {
  it("draws a JPEG of the right size in every shape", async () => {
    const p = await photo();
    for (const size of SIZES) {
      const jpg = await renderCreative({ size, name: "Men's Cotton Polo", price: 549, compareAtPrice: 729, discountPercent: 25, siteHost: "shop.example", photo: p });
      const meta = await sharp(jpg).metadata();
      assert.equal(meta.format, "jpeg", size);
      assert.deepEqual([meta.width, meta.height], [SIZE_PX[size].width, SIZE_PX[size].height], size);
      assert.ok(jpg.length > 5_000 && jpg.length < 700_000, `${size}: ${jpg.length} bytes`);
    }
  });
  
  it("draws Bengali names without a discount", async () => {
    const jpg = await renderCreative({ size: "4:5", name: "পুরুষদের কটন পোলো শার্ট", price: 1299, compareAtPrice: null, discountPercent: null, siteHost: "", photo: await photo() });
    assert.equal((await sharp(jpg).metadata()).format, "jpeg");
  });
  
  it("draws no badge or old price when the discount is not given", async () => {
    const p = await photo();
    const plain = await renderCreative({ ...base, size: "1:1", photo: p });
    const sale = await renderCreative({ ...base, size: "1:1", compareAtPrice: 729, discountPercent: 25, photo: p });
    assert.notDeepEqual(plain, sale);
  });
  
  it("draws feature pills and a category tag from the description, in every shape", async () => {
    const p = await photo();
    const html = "<ul><li>Soft cotton fabric</li><li>Regular fit, easy to wash</li><li>পাঁচটি রঙে পাওয়া যায়</li><li>Does not fade</li></ul><p>Product code: MS-1. Delivery 60 tk.</p>";
    for (const size of SIZES) {
      const plain = await renderCreative({ ...base, size, photo: p });
      const rich = await renderCreative({ ...base, size, photo: p, descriptionHtml: html, categoryName: "Men's Fashion" });
      assert.equal((await sharp(rich).metadata()).format, "jpeg", size);
      assert.notDeepEqual(plain, rich, size);
    }
  });
  
  it("copes with a very long name, a long price and a long site address", async () => {
    const jpg = await renderCreative({ size: "9:16", name: "Premium ".repeat(30), price: 129999, compareAtPrice: 149999, discountPercent: 13, siteHost: "a-very-long-store-name.example-hosting-provider.workers.dev", photo: await photo(), categoryName: "A Very Long Category Name That Goes On", descriptionHtml: "<p>" + "Long sentence without any stop ".repeat(10) + "</p>" });
    assert.equal((await sharp(jpg).metadata()).format, "jpeg");
  });
  
  it("can cut the edges off the supplier photo", async () => {
    // A red stripe along the left edge, like a watermark: cutting 10% off every edge removes it.
    const stripe = await sharp({ create: { width: 40, height: 800, channels: 3, background: "#cc0000" } }).png().toBuffer();
    const p = await sharp({ create: { width: 640, height: 800, channels: 3, background: "#3366aa" } }).composite([{ input: stripe, left: 0, top: 0 }]).png().toBuffer();
    const a = await renderCreative({ ...base, size: "1:1", photo: p });
    const b = await renderCreative({ ...base, size: "1:1", photo: p, cropEdgesPercent: 10 });
    assert.notDeepEqual(a, b);
  });
  
  it("refuses a photo it cannot read or that is tiny", async () => {
    const input = { ...base, size: "1:1"
      as const };
    await assert.rejects(renderCreative({ ...input, photo: Buffer.from("not an image") }));
    const tiny = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer();
    await assert.rejects(renderCreative({ ...input, photo: tiny }), /too small/);
  });
});

describe("extractFeatures", () => {
  it("takes list items, in order, and drops codes, prices, delivery and contact lines", () => {
    const html = "<ul><li>Soft cotton fabric</li><li>Product code: MS-1</li><li>Regular fit</li><li>Price 549 tk</li><li>Free delivery all over Bangladesh</li><li>WhatsApp us now</li></ul>";
    assert.deepEqual(extractFeatures(html, 4, 30), ["Soft cotton fabric", "Regular fit"]);
  });
  
  it("splits a paragraph into sentences and a line at bullet signs", () => {
    assert.deepEqual(extractFeatures("<p>Lightweight body. Long battery life! ঠান্ডা পানি সহনশীল।</p>", 4, 30), ["Lightweight body", "Long battery life", "ঠান্ডা পানি সহনশীল"]);
    assert.deepEqual(extractFeatures("✔ Waterproof ✔ Dust proof • Shock proof", 4, 30), ["Waterproof", "Dust proof", "Shock proof"]);
  });
  
  it("strips list numbers and dashes, decodes entities, removes duplicates", () => {
    assert.deepEqual(extractFeatures("<p>1. Tom &amp; Jerry print</p><p>- tom &amp; jerry print</p><p>2) Soft fabric</p>", 4, 30), ["Tom & Jerry print", "Soft fabric"]);
  });
  
  it("puts lines that fit first, cuts long ones at a word, and stops at the maximum", () => {
    const long = "A very long feature line that does not fit in the pill at all";
    const out = extractFeatures(`<li>${long}</li><li>Short one</li><li>Another short</li>`, 2, 24);
    assert.deepEqual(out.slice(0, 2), ["Short one", "Another short"]);
    const cut = extractFeatures(`<li>${long}</li>`, 4, 24);
    assert.ok(cut[0].length <= 24 && cut[0].endsWith("…"), cut[0]);
  });
  
  it("returns nothing for empty text, paragraphs that are too long, or lines with no letters", () => {
    assert.deepEqual(extractFeatures("", 4, 30), []);
    assert.deepEqual(extractFeatures(null, 4, 30), []);
    assert.deepEqual(extractFeatures("<p>12345 - 6789</p>", 4, 30), []);
    assert.deepEqual(extractFeatures(`<p>${"word ".repeat(40)}</p>`, 4, 30), []);
    assert.deepEqual(extractFeatures("<li>Soft</li>", 0, 30), []);
  });
});

describe("allowance", () => {
  it("gives Bengali text more characters than Latin text", () => {
    assert.equal(allowance("Cotton", 30), 30);
    assert.equal(allowance("সুতি কাপড়", 30, 1.5), 45);
  });
});

describe("shortName", () => {
  it("keeps short names and cuts long ones at a word", () => {
    assert.equal(shortName("Polo Shirt"), "Polo Shirt");
    const long = shortName("Premium Cotton Polo Shirt For Men Regular Fit Summer Collection 2026 Edition Blue", 40);
    assert.ok(long.length <= 40 && long.endsWith("…"));
    assert.ok(!long.includes("Sum"), "cut before a half word: " + long);
  });
});