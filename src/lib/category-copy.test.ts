import assert from "node:assert/strict";
import { test } from "node:test";
import { categoryCopy } from "./category-copy";

test("known categories have their own text", () => {
  for (const slug of ["womens-fashion", "mens-fashion", "kids-zone", "gadgets-electronics", "home-lifestyle", "winter"]) {
    const c = categoryCopy(slug, "X");
    assert.ok(c.description.length >= 80 && c.description.length <= 170, `${slug} description length ${c.description.length}`);
    assert.ok(c.about.length > 150, slug);
  }
});

test("an unknown category falls back to generic text with its name", () => {
  const c = categoryCopy("shoes", "Shoes");
  assert.ok(c.intro.includes("Shoes") && c.description.includes("Shoes") && c.about.includes("Shoes"));
});
