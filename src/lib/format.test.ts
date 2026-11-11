import assert from "node:assert/strict";
import { test } from "node:test";
import { discountPercent, formatAgo, formatPrice, stripTags, truncate } from "./format";

test("formatPrice adds the taka sign and grouping", () => {
  assert.equal(formatPrice(549), "৳549");
  assert.equal(formatPrice(1299.4), "৳1,299");
  assert.equal(formatPrice(null), "");
  assert.equal(formatPrice(Number.NaN), "");
});

test("discountPercent only reports a real discount", () => {
  assert.equal(discountPercent(549, 699), 21);
  assert.equal(discountPercent(549, 549), null);
  assert.equal(discountPercent(549, 400), null);
  assert.equal(discountPercent(null, 699), null);
  assert.equal(discountPercent(699, null), null);
});

test("stripTags flattens sanitized html", () => {
  assert.equal(stripTags("<p>Soft &amp; warm</p><ul><li>One</li><li>Two</li></ul>"), "Soft & warm One Two");
  assert.equal(stripTags(null), "");
  assert.equal(stripTags("a<br>b"), "a b");
});

test("truncate cuts at a word boundary", () => {
  assert.equal(truncate("short", 20), "short");
  const out = truncate("one two three four five six seven", 18);
  assert.ok(out.endsWith("…"));
  assert.ok(out.length <= 18);
  assert.ok(!out.includes("fiv"));
});

test("formatAgo reads naturally and survives bad input", () => {
  const now = new Date("2026-11-08T12:00:00Z");
  assert.equal(formatAgo("2026-11-08T11:59:40Z", now), "just now");
  assert.equal(formatAgo("2026-11-08T11:55:00Z", now), "5 min ago");
  assert.equal(formatAgo("2026-11-08T09:00:00Z", now), "3 h ago");
  assert.equal(formatAgo("2026-11-07T11:00:00Z", now), "1 day ago");
  assert.equal(formatAgo("2026-11-01T12:00:00Z", now), "7 days ago");
  assert.equal(formatAgo("", now), "");
  assert.equal(formatAgo("not a date", now), "");
  assert.equal(formatAgo(null, now), "");
});
