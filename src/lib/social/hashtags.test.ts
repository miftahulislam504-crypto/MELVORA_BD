import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_SOCIAL_CONFIG, parseSocialConfig } from "./config";
import { hashtagsFor, toHashtag } from "./hashtags";

describe("toHashtag", () => {
  it("joins words and drops punctuation", () => {
    assert.equal(toHashtag("Men's Fashion"), "MensFashion");
    assert.equal(toHashtag("home & kitchen"), "HomeKitchen");
    assert.equal(toHashtag("OnlineShopBD"), "OnlineShopBD");
  });
  it("keeps Bengali words", () => {
    assert.equal(toHashtag("ছেলেদের পোশাক"), "ছেলেদেরপোশাক");
  });
  it("refuses empty, number-only and very long tags", () => {
    assert.equal(toHashtag("!!!"), null);
    assert.equal(toHashtag("2026"), null);
    assert.equal(toHashtag("a"), null);
    assert.equal(toHashtag("x".repeat(41)), null);
  });
});

describe("hashtagsFor", () => {
  const config = parseSocialConfig({ hashtags: { base: ["MIxShopBD", "OnlineShopBD", "CashOnDelivery"], perPlatform: { telegram: 5, facebook: 5, instagram: 4 }, byCategory: { "mens-fashion": ["Panjabi", "MensWear"] } } }).config;

  it("puts the shop tag first, then the category, then the extras, then the shared tags", () => {
    assert.deepEqual(hashtagsFor({ slug: "mens-fashion", name: "Men's Fashion" }, config, "telegram"), ["MIxShopBD", "MensFashion", "Panjabi", "MensWear", "OnlineShopBD"]);
  });
  it("stops at the platform's limit", () => {
    assert.equal(hashtagsFor({ slug: "mens-fashion", name: "Men's Fashion" }, config, "instagram").length, 4);
  });
  it("works without a category", () => {
    assert.deepEqual(hashtagsFor({ slug: null, name: null }, config, "facebook"), ["MIxShopBD", "OnlineShopBD", "CashOnDelivery"]);
  });
  it("never repeats a tag, whatever the letter case", () => {
    const c = parseSocialConfig({ hashtags: { base: ["MIxShopBD", "mixshopbd"], byCategory: { x: ["Offer", "offer"] } } }).config;
    const tags = hashtagsFor({ slug: "x", name: "Offer" }, c, "facebook").map((t) => t.toLowerCase());
    assert.equal(new Set(tags).size, tags.length);
  });
  it("gives nothing when the limit is 0", () => {
    const c = parseSocialConfig({ hashtags: { perPlatform: { telegram: 0 } } }).config;
    assert.deepEqual(hashtagsFor({ slug: null, name: "Shoes" }, c, "telegram"), []);
  });
  it("default config has a shop tag", () => {
    assert.equal(hashtagsFor({ slug: null, name: null }, DEFAULT_SOCIAL_CONFIG, "telegram")[0], "MelvoraBD");
  });
});
