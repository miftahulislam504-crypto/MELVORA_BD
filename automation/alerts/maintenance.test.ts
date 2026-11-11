import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMaintenance, storagePathOf } from "./maintenance";

test("storagePathOf takes the file path out of a public picture address", () => {
  assert.equal(storagePathOf("https://abc.supabase.co/storage/v1/object/public/social-creatives/2026-08/12-square-99.jpg"), "2026-08/12-square-99.jpg");
  assert.equal(storagePathOf("https://abc.supabase.co/storage/v1/object/public/social-creatives/2026-08/a%20b.jpg?t=1"), "2026-08/a b.jpg");
});

test("storagePathOf refuses anything that is not one of our pictures", () => {
  assert.equal(storagePathOf(null), null);
  assert.equal(storagePathOf(""), null);
  assert.equal(storagePathOf("https://abc.supabase.co/storage/v1/object/public/product-images/x.jpg"), null);
  assert.equal(storagePathOf("https://elsewhere.example/a.jpg"), null);
  assert.equal(storagePathOf("https://abc.supabase.co/storage/v1/object/public/social-creatives/"), null);
  assert.equal(storagePathOf("https://abc.supabase.co/storage/v1/object/public/social-creatives/../secret.jpg"), null);
  assert.equal(storagePathOf("https://abc.supabase.co/storage/v1/object/public/social-creatives/%2E%2E/secret.jpg"), null);
});

test("the report is one readable line", () => {
  assert.equal(formatMaintenance({ imagesRemoved: 3, pruned: { ai_runs: 5, social_posts: 2 }, problems: [] }), "Clean-up: ai_runs 5, social_posts 2; 3 old pictures removed.");
  assert.match(formatMaintenance({ imagesRemoved: 0, pruned: null, problems: ["x failed"] }), /not done; 0 old pictures removed; problems: x failed/);
});
