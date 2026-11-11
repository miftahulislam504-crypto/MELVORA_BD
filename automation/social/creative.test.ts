import assert from "node:assert/strict";
import { describe, it } from "node:test";
import sharp from "sharp";
import { SIZE_PX, SIZES } from "../../src/lib/social/types";
import { renderCreative, shortName } from "./creative";

const photo = () => sharp({ create: { width: 640, height: 800, channels: 3, background: "#3366aa" } }).png().toBuffer();

describe("renderCreative", () => {
  it("draws a JPEG of the right size in every shape", async () => {
    const p = await photo();
    for (const size of SIZES) {
      const jpg = await renderCreative({ size, name: "Men's Cotton Polo", price: 549, compareAtPrice: 729, discountPercent: 25, siteHost: "shop.example", photo: p });
      const meta = await sharp(jpg).metadata();
      assert.equal(meta.format, "jpeg", size);
      assert.deepEqual([meta.width, meta.height], [SIZE_PX[size].width, SIZE_PX[size].height], size);
      assert.ok(jpg.length > 5_000 && jpg.length < 400_000, `${size}: ${jpg.length} bytes`);
    }
  });

  it("draws Bengali names without a discount", async () => {
    const jpg = await renderCreative({ size: "4:5", name: "পুরুষদের কটন পোলো শার্ট", price: 1299, compareAtPrice: null, discountPercent: null, siteHost: "", photo: await photo() });
    assert.equal((await sharp(jpg).metadata()).format, "jpeg");
  });

  it("draws no badge or old price when the discount is not given", async () => {
    const p = await photo();
    const plain = await renderCreative({ size: "1:1", name: "Shirt", price: 549, compareAtPrice: null, discountPercent: null, siteHost: "", photo: p });
    const sale = await renderCreative({ size: "1:1", name: "Shirt", price: 549, compareAtPrice: 729, discountPercent: 25, siteHost: "", photo: p });
    assert.notDeepEqual(plain, sale);
  });

  it("can cut the edges off the supplier photo", async () => {
    // A red stripe along the left edge, like a watermark: cutting 10% off every edge removes it.
    const stripe = await sharp({ create: { width: 40, height: 800, channels: 3, background: "#cc0000" } }).png().toBuffer();
    const p = await sharp({ create: { width: 640, height: 800, channels: 3, background: "#3366aa" } }).composite([{ input: stripe, left: 0, top: 0 }]).png().toBuffer();
    const a = await renderCreative({ size: "1:1", name: "Shirt", price: 549, compareAtPrice: null, discountPercent: null, siteHost: "", photo: p });
    const b = await renderCreative({ size: "1:1", name: "Shirt", price: 549, compareAtPrice: null, discountPercent: null, siteHost: "", photo: p, cropEdgesPercent: 10 });
    assert.notDeepEqual(a, b);
  });

  it("refuses a photo it cannot read or that is tiny", async () => {
    const base = { size: "1:1" as const, name: "Shirt", price: 549, compareAtPrice: null, discountPercent: null, siteHost: "" };
    await assert.rejects(renderCreative({ ...base, photo: Buffer.from("not an image") }));
    const tiny = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer();
    await assert.rejects(renderCreative({ ...base, photo: tiny }), /too small/);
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
