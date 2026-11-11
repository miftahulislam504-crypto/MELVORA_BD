import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isEligible, rankCandidates, scoreCandidate, type RankOptions } from "./select";
import { candidate } from "./test-helpers";

const NOW = Date.parse("2026-11-09T06:00:00.000Z");
const opts = (o: Partial<RankOptions> = {}): RankOptions => ({ now: NOW, newDays: 7, recentCategoryIds: [], showDiscount: true, random: () => 0, ...o });
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

describe("isEligible", () => {
  it("needs a price, a name, a slug and a picture", () => {
    assert.equal(isEligible(candidate()), true);
    assert.equal(isEligible(candidate({ sellingPrice: 0 })), false);
    assert.equal(isEligible(candidate({ sellingPrice: Number.NaN })), false);
    assert.equal(isEligible(candidate({ name: "  " })), false);
    assert.equal(isEligible(candidate({ imageUrl: "" })), false);
    assert.equal(isEligible(candidate({ slug: "" })), false);
  });
});

describe("rankCandidates", () => {
  it("puts a discounted product above a plain one", () => {
    const plain = candidate({ id: "plain", createdAt: daysAgo(100) });
    const sale = candidate({ id: "sale", createdAt: daysAgo(100), sellingPrice: 549, compareAtPrice: 729 });
    assert.deepEqual(rankCandidates([plain, sale], opts()).map((c) => c.id), ["sale", "plain"]);
  });

  it("puts a new product above an old one, and a fresher one above an older new one", () => {
    const old = candidate({ id: "old", createdAt: daysAgo(100) });
    const week = candidate({ id: "week", createdAt: daysAgo(6) });
    const fresh = candidate({ id: "fresh", createdAt: daysAgo(1) });
    assert.deepEqual(rankCandidates([old, week, fresh], opts()).map((c) => c.id), ["fresh", "week", "old"]);
  });

  it("ignores the discount when it may not be shown", () => {
    const plain = candidate({ id: "plain", createdAt: daysAgo(100), isMirrored: true });
    const sale = candidate({ id: "sale", createdAt: daysAgo(100), isMirrored: false, compareAtPrice: 729 });
    assert.deepEqual(rankCandidates([sale, plain], opts({ showDiscount: false })).map((c) => c.id), ["plain", "sale"]);
  });

  it("avoids the category that was just posted", () => {
    const sameCategory = candidate({ id: "same", categoryId: 1, createdAt: daysAgo(100) });
    const other = candidate({ id: "other", categoryId: 2, createdAt: daysAgo(100) });
    assert.deepEqual(rankCandidates([sameCategory, other], opts({ recentCategoryIds: [1] })).map((c) => c.id), ["other", "same"]);
  });

  it("does not penalise products without a category", () => {
    const none = candidate({ id: "none", categoryId: null });
    assert.equal(scoreCandidate(none, opts({ recentCategoryIds: [null, null] })), scoreCandidate(none, opts()));
  });

  it("leaves out products that cannot be posted", () => {
    const bad = candidate({ id: "bad", sellingPrice: 0 });
    const good = candidate({ id: "good" });
    assert.deepEqual(rankCandidates([bad, good], opts()).map((c) => c.id), ["good"]);
  });

  it("uses a little luck between equal products", () => {
    const a = candidate({ id: "a", createdAt: daysAgo(100) });
    const b = candidate({ id: "b", createdAt: daysAgo(100) });
    const values = [0.1, 0.9];
    let i = 0;
    const ranked = rankCandidates([a, b], opts({ random: () => values[i++ % 2] }));
    assert.equal(ranked[0].id, "b");
  });
});
