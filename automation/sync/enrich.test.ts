import assert from "node:assert/strict";
import { test } from "node:test";
import type { DetailSupport } from "./adapter";
import { mergeDetail, normalizeDropbazarProduct, withUpdatedAt } from "./dropbazar";
import { enrichWithDetail } from "./enrich";
import { prepareProduct, type PrepareContext } from "./prepare";
import { DEFAULT_POLICY } from "./pricing";
import type { RawProduct } from "./supplier";

const ctx: PrepareContext = { categoryIds: new Map(), rules: new Map(), variantLabels: {}, activeStatuses: null, maxImages: 4, policy: DEFAULT_POLICY };
const listRow = (id: number): RawProduct => ({ id, title: `Product ${id}`, thumbnail: `https://cdn.test/${id}.jpg`, price: 400, suggested_price: 600, stock: true });

/** List-level prepared products, hashed like run.ts does for a supplier with a detail step. */
function listPrepared(ids: number[]) {
  const rawById = new Map(ids.map((id) => [id, listRow(id)]));
  const prepared = ids.map((id) => {
    const p = prepareProduct(normalizeDropbazarProduct(rawById.get(id)!)!, ctx);
    return { ...p, hash: withUpdatedAt(p.hash, rawById.get(id)!) };
  });
  return { rawById, prepared };
}

function detailSupport(fetch: (id: number) => Promise<RawProduct | null>, newBudget = 100): DetailSupport {
  return { fetch, merge: mergeDetail, listHash: withUpdatedAt, newBudget };
}

const run = (ids: number[], existing: number[], support: DetailSupport) => {
  const { rawById, prepared } = listPrepared(ids);
  return enrichWithDetail({
    toWrite: prepared,
    existingIds: new Set(existing),
    rawById,
    detail: support,
    normalize: normalizeDropbazarProduct,
    prepare: (n) => prepareProduct(n, ctx),
  }).then((r) => ({ r, prepared }));
};

const full = (id: number): RawProduct => ({ id, description: `About ${id}`, images: [`https://cdn.test/${id}-b.jpg`, `https://cdn.test/${id}-c.jpg`] });

test("a read detail adds description and gallery, and the stored hash stays the list hash", async () => {
  const { r, prepared } = await run([1, 2], [], detailSupport(async (id) => full(id)));
  assert.equal(r.fetched, 2);
  assert.equal(r.failed, 0);
  assert.equal(r.pending, 0);
  assert.equal(r.kept[0].row.description_html, "<p>About 1</p>");
  assert.deepEqual(r.kept[0].imagePaths, ["https://cdn.test/1.jpg", "https://cdn.test/1-b.jpg", "https://cdn.test/1-c.jpg"]);
  assert.equal(r.kept[0].hash, prepared[0].hash);
});

test("a changed product that already exists is skipped when its detail fails, so nothing saved is wiped", async () => {
  const { r } = await run([1], [1], detailSupport(async () => Promise.reject(new Error("HTTP 500"))));
  assert.equal(r.kept.length, 0);
  assert.equal(r.skippedExisting, 1);
  assert.equal(r.failed, 1);
  assert.equal(r.pending, 0);
});

test("a changed existing product whose detail is gone (404) is skipped too", async () => {
  const { r } = await run([1], [1], detailSupport(async () => null));
  assert.equal(r.kept.length, 0);
  assert.equal(r.skippedExisting, 1);
});

test("a new product whose detail fails is saved from the list row and marked pending", async () => {
  const { r, prepared } = await run([7], [], detailSupport(async () => Promise.reject(new Error("HTTP 500"))));
  assert.equal(r.kept.length, 1);
  assert.equal(r.pending, 1);
  assert.equal(r.kept[0].hash, `${prepared[0].hash}~pending`);
  assert.notEqual(r.kept[0].hash, prepared[0].hash); // so the next run sees a change and tries again
  assert.equal(r.kept[0].row.description_html, null);
});

test("new products over the budget are saved pending without a request; existing ones are not limited by it", async () => {
  const asked: number[] = [];
  const { r } = await run([1, 2, 3, 4], [4], detailSupport(async (id) => (asked.push(id), full(id)), 2));
  assert.deepEqual(asked.sort(), [1, 2, 4]);
  assert.equal(r.fetched, 3);
  assert.equal(r.pending, 1);
  assert.equal(r.kept.length, 4);
  assert.match(r.kept.find((p) => p.supplierProductId === 3)!.hash, /~pending$/);
});

test("after five failures in a row it stops asking and keeps the run short", async () => {
  let calls = 0;
  const ids = Array.from({ length: 12 }, (_, i) => i + 1);
  const { r } = await run(ids, [], detailSupport(async () => (calls++, Promise.reject(new Error("down")))));
  assert.equal(calls, 5);
  assert.equal(r.fetched, 0);
  assert.equal(r.failed, 12);
  assert.equal(r.pending, 12);
  assert.equal(r.kept.length, 12); // all new, all saved from the list row
});

test("one failure among successes does not trip the give-up rule", async () => {
  const { r } = await run([1, 2, 3, 4, 5, 6, 7, 8], [], detailSupport(async (id) => (id % 2 === 0 ? Promise.reject(new Error("blip")) : full(id))));
  assert.equal(r.fetched, 4);
  assert.equal(r.failed, 4);
  assert.equal(r.pending, 4);
});
