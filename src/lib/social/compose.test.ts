import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { composePost, isPlaceholderSite, productLink, TEXT_LIMIT } from "./compose";

describe("productLink", () => {
  it("adds tracking words for Telegram and Facebook", () => {
    assert.equal(productLink("https://shop.example/", "blue-shirt", "telegram"), "https://shop.example/product/blue-shirt?utm_source=telegram&utm_medium=social&utm_campaign=auto");
    assert.match(productLink("https://shop.example", "blue-shirt", "facebook"), /utm_source=facebook/);
  });
  it("gives Instagram plain text without the protocol", () => {
    assert.equal(productLink("https://shop.example", "blue-shirt", "instagram"), "shop.example/product/blue-shirt");
  });
  it("encodes the slug", () => {
    assert.match(productLink("https://shop.example", "a b", "telegram"), /\/product\/a%20b\?/);
  });
});

describe("isPlaceholderSite", () => {
  it("rejects local and invalid addresses", () => {
    for (const url of ["http://localhost:3000", "http://127.0.0.1:3000", "", "not a url", "http://shop.local"]) assert.equal(isPlaceholderSite(url), true, url);
  });
  it("accepts a real address", () => {
    assert.equal(isPlaceholderSite("https://mix-shop-bd.pages.dev"), false);
  });
});

describe("composePost", () => {
  const base = { caption: "দারুণ একটি পোলো শার্ট। দাম মাত্র ৳549।", link: "https://shop.example/product/x", hashtags: ["MIxShopBD", "OnlineShopBD"] };

  it("puts the caption, the link and the tags in that order", () => {
    assert.equal(composePost({ platform: "telegram", ...base }), "দারুণ একটি পোলো শার্ট। দাম মাত্র ৳549।\n\nঅর্ডার করুন: https://shop.example/product/x\n\n#MIxShopBD #OnlineShopBD");
  });
  it("leaves out the tag line when there are no tags", () => {
    const text = composePost({ platform: "facebook", ...base, hashtags: [] });
    assert.equal(text.endsWith("https://shop.example/product/x"), true);
  });
  it("uses a different label on Instagram", () => {
    assert.match(composePost({ platform: "instagram", ...base }), /ওয়েবসাইট: /);
  });
  it("drops tags first when the text is too long", () => {
    const caption = "ক".repeat(980);
    const text = composePost({ platform: "telegram", caption, link: "https://s.example/p", hashtags: ["MIxShopBD", "OnlineShopBD", "CashOnDelivery"] });
    assert.ok(text.length <= TEXT_LIMIT.telegram);
    assert.ok(text.includes(caption), "the caption is kept whole while tags can still go");
    assert.ok(!text.includes("#CashOnDelivery"));
  });
  it("shortens the caption itself only when it has to", () => {
    const caption = `${"ক".repeat(500)}। ${"খ".repeat(700)}`;
    const text = composePost({ platform: "telegram", caption, link: "https://s.example/p", hashtags: ["A1"] });
    assert.ok(text.length <= TEXT_LIMIT.telegram);
    assert.ok(text.includes("https://s.example/p"), "the link survives");
    assert.ok(!text.includes("খ".repeat(10)), "the second sentence was cut");
  });
});
