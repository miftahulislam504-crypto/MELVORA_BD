import assert from "node:assert/strict";
import { test } from "node:test";
import type { AiResult } from "../../src/lib/ai/router";
import type { ProductContent } from "../../src/lib/ai/product-content";
import { aiWasUnavailable, formatSeoReport, runSeoContent, type SeoCandidate, type SeoDeps, type SeoOptions, type SeoStore } from "./pipeline";
import { sourceHash } from "./store";

const CONTENT: ProductContent = { title: "Men's Navy Polo Shirt", meta_description: "meta", description_en: "English **text**", description_bn: "বাংলা লেখা" };

const candidate = (n: number, extra: Partial<SeoCandidate> = {}): SeoCandidate => ({
  id: `id-${n}`, slug: `shirt-${n}`, name: `Shirt ${n}`, product_code: `S-${n}`, description_html: "<p>Soft cotton</p>", thumbnail_url: "https://img.test/a.jpg",
  category_name: "Men's Fashion", source_hash: `hash-${n}`, seo_attempts: 0, seo_failed_hash: null, ...extra,
});

const attempt = (kind?: string) => ({ provider: "gemini", model: "m", ok: !kind, ...(kind ? { kind: kind as never } : {}), ms: 1 });
const good = (): AiResult<ProductContent> => ({ ok: true, source: "provider", provider: "gemini", model: "m", text: "", value: CONTENT, attempts: [attempt()], latencyMs: 1 });
const none = (kinds: string[]): AiResult<ProductContent> => ({ ok: false, source: "none", provider: null, model: null, text: "", value: null, attempts: kinds.map(attempt), latencyMs: 1, error: "nothing" });

function harness(items: SeoCandidate[], answers: AiResult<ProductContent>[], opts: Partial<SeoOptions> = {}) {
  const saved: { id: string; content: ProductContent; hash: string; provider: string }[] = [];
  const failed: { id: string; error: string }[] = [];
  const calls: { description: string; images: number }[] = [];
  let resets = 0;
  const store: SeoStore = {
    candidates: async (limit) => items.slice(0, limit),
    saveContent: async (id, content, meta) => void saved.push({ id, content, ...meta }),
    markFailed: async (c, error) => void failed.push({ id: c.id, error }),
    resetFailures: async () => void resets++,
  };
  let n = 0;
  const deps: SeoDeps = {
    store,
    ai: async (input) => {
      calls.push({ description: input.description, images: input.images?.length ?? 0 });
      return answers[Math.min(n++, answers.length - 1)];
    },
    loadImage: async (url) => (url ? { mimeType: "image/jpeg", data: "QQ==" } : null),
    sleep: async () => {},
    log: () => {},
  };
  const options: SeoOptions = { limit: 10, delayMs: 0, dryRun: false, retryFailed: false, maxConsecutiveFailures: 3, ...opts };
  return { run: () => runSeoContent(options, deps), saved, failed, calls, resets: () => resets };
}

test("content is written for each product with the supplier text as plain text and the photo attached", async () => {
  const h = harness([candidate(1), candidate(2)], [good()]);
  const report = await h.run();
  assert.equal(report.written, 2);
  assert.deepEqual(h.saved.map((s) => [s.id, s.hash, s.provider]), [["id-1", "hash-1", "gemini/m"], ["id-2", "hash-2", "gemini/m"]]);
  assert.equal(h.saved[0].content.description_en, "English text", "stray markdown is removed before saving");
  assert.deepEqual(h.calls[0], { description: "Soft cotton", images: 1 });
});

test("a product without a photo is still written from the text", async () => {
  const h = harness([candidate(1, { thumbnail_url: null })], [good()]);
  await h.run();
  assert.equal(h.calls[0].images, 0);
  assert.equal(h.saved.length, 1);
});

test("a dry run saves nothing and does not reset failures", async () => {
  const h = harness([candidate(1)], [good()], { dryRun: true, retryFailed: true });
  const report = await h.run();
  assert.equal(report.written, 1);
  assert.equal(h.saved.length, 0);
  assert.equal(h.resets(), 0);
});

test("--retry-failed lets failed products be tried again before the work list is read", async () => {
  const h = harness([], [good()], { retryFailed: true });
  await h.run();
  assert.equal(h.resets(), 1);
});

test("an answer that failed the checks counts against the product, provider trouble does not", async () => {
  const h = harness([candidate(1), candidate(2)], [none(["invalid_output"]), none(["rate_limit", "timeout"])]);
  const report = await h.run();
  assert.equal(report.failed, 1);
  assert.deepEqual(h.failed.map((f) => f.id), ["id-1"]);
  assert.deepEqual(report.results.map((r) => r.status), ["failed", "unavailable"]);
});

test("the run stops early when the AI cannot be reached three times in a row, and blames no product", async () => {
  const h = harness([1, 2, 3, 4, 5].map((n) => candidate(n)), [none(["circuit_open"])]);
  const report = await h.run();
  assert.equal(report.aiUnavailable, true);
  assert.equal(h.calls.length, 3);
  assert.equal(h.failed.length, 0);
});

test("one good answer in between resets the count of unreachable answers", async () => {
  const h = harness([1, 2, 3, 4, 5].map((n) => candidate(n)), [none(["server"]), none(["server"]), good(), none(["server"]), none(["server"])]);
  const report = await h.run();
  assert.equal(report.aiUnavailable, false);
  assert.equal(report.written, 1);
});

test("no configured provider (no attempts at all) counts as unreachable", () => {
  assert.equal(aiWasUnavailable({ attempts: [] }), true);
  assert.equal(aiWasUnavailable(none(["invalid_output"])), false);
  assert.equal(aiWasUnavailable(none(["rate_limit", "invalid_output"])), false);
});

test("the report lists what was written", async () => {
  const h = harness([candidate(1)], [good()], { dryRun: true });
  const text = formatSeoReport(await h.run());
  assert.ok(text.includes("dry run") && text.includes("Men's Navy Polo Shirt") && text.includes("বাংলা লেখা") && text.includes("photo sent"));
});

test("the source hash matches the database's md5(name || E'\\n' || coalesce(description_html, ''))", () => {
  assert.equal(sourceHash("Shirt", "<p>Soft</p>"), "58264722d1cf154e1230f3f75b7399a2");
  assert.equal(sourceHash("Shirt", null), "ccbff4cebf9299ac36e0a464b23fc9e6");
});
