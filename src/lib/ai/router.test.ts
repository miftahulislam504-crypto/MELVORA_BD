import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryBreakerStore, type BreakerStore } from "./breaker";
import { parseAiConfig } from "./config";
import { runAi, type AiTask, type RouterDeps, type RunLog } from "./router";
import type { FetchLike } from "./types";

const { config } = parseAiConfig({
  budgetMs: 25_000,
  breaker: { failureThreshold: 2, cooldownMs: 60_000, rateLimitCooldownMs: 30_000, authCooldownMs: 600_000, maxCooldownMs: 600_000 },
  providers: [
    { id: "gemini", type: "gemini", model: "g1", keyEnv: ["GEMINI_API_KEY"], timeoutMs: 8000, retries: 1 },
    { id: "groq", type: "openai", baseUrl: "https://groq.test/v1", model: "q1", keyEnv: ["GROQ_API_KEY"], timeoutMs: 8000, retries: 0 },
    { id: "cf", type: "cloudflare", model: "@cf/m", keyEnv: ["CF_ACCOUNT", "CF_TOKEN"], timeoutMs: 8000, retries: 0 },
  ],
});
const ENV = { GEMINI_API_KEY: "gemini-secret-key", GROQ_API_KEY: "groq-secret-key", CF_ACCOUNT: "acct-123456", CF_TOKEN: "cf-secret-token" };

const GOOD = "এই পণ্যটি খুবই ভালো, দাম ৳549";
const gemini = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] }));
const openai = (text: string) => new Response(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: "stop" }] }));
const cfReply = (text: string) => new Response(JSON.stringify({ success: true, result: { response: text } }));
const status = (code: number, body = "error", headers: Record<string, string> = {}) => new Response(body, { status: code, headers });

type Responder = () => Response | Promise<Response>;
type Script = Partial<Record<"gemini" | "groq" | "cf", Responder[]>>;

/** Fake providers: each host plays its list of responders in order (the last one repeats). Time only moves when told to. */
function harness(script: Script, extra: Partial<RouterDeps> = {}) {
  const clock = { t: 1_000_000 };
  const calls: string[] = [];
  const sleeps: number[] = [];
  const logs: RunLog[] = [];
  const store = new MemoryBreakerStore();
  const fetchImpl: FetchLike = async (url) => {
    const id = url.includes("generativelanguage") ? "gemini" : url.includes("groq.test") ? "groq" : "cf";
    calls.push(id);
    const list = script[id] ?? [() => status(500)];
    const responder = list[Math.min(calls.filter((c) => c === id).length - 1, list.length - 1)];
    return responder();
  };
  const deps: RouterDeps = {
    config,
    env: ENV,
    fetchImpl,
    store,
    log: (entry) => void logs.push(entry),
    now: () => clock.t,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock.t += ms;
    },
    ...extra,
  };
  return { deps, calls, sleeps, logs, clock, store };
}

const task: AiTask<{ price: number }> = {
  name: "test_task",
  system: () => "sys",
  user: (i) => `price ${i.price}`,
  spec: (i) => ({ bengaliMinRatio: 0.6, numbers: { required: [String(i.price)], allowed: [] } }),
  template: (i) => `ধন্যবাদ, দাম ৳${i.price}`,
};

test("the first provider answers: one call, success logged, nothing else touched", async () => {
  const h = harness({ gemini: [() => gemini(GOOD)] });
  const r = await runAi(task, { price: 549 }, h.deps);
  assert.ok(r.ok && r.source === "provider" && r.provider === "gemini" && r.model === "g1");
  assert.equal(r.text, GOOD);
  assert.deepEqual(h.calls, ["gemini"]);
  assert.deepEqual(h.logs.map((l) => [l.task, l.provider, l.success, l.kind]), [["test_task", "gemini", true, null]]);
});

test("a rate limit moves straight to the next provider without retrying, and the provider is then skipped", async () => {
  const h = harness({ gemini: [() => status(429, "quota", { "retry-after": "20" })], groq: [() => openai(GOOD)] });
  const first = await runAi(task, { price: 549 }, h.deps);
  assert.equal(first.provider, "groq");
  assert.deepEqual(h.calls, ["gemini", "groq"], "no retry after a 429");
  assert.deepEqual(h.sleeps, []);
  assert.equal(first.attempts[0].kind, "rate_limit");

  const second = await runAi(task, { price: 549 }, h.deps);
  assert.equal(second.provider, "groq");
  assert.deepEqual(h.calls, ["gemini", "groq", "groq"], "gemini is paused, not called");
  assert.equal(second.attempts[0].kind, "circuit_open");

  h.clock.t += 21_000;
  await runAi(task, { price: 549 }, h.deps);
  assert.equal(h.calls.filter((c) => c === "gemini").length, 2, "tried again once the pause ended");
});

test("a timeout is retried on the same provider after a short wait", async () => {
  const slow = Object.assign(new Error("aborted"), { name: "TimeoutError" });
  const h = harness({ gemini: [() => Promise.reject(slow), () => gemini(GOOD)] });
  const r = await runAi(task, { price: 549 }, h.deps);
  assert.ok(r.ok && r.provider === "gemini");
  assert.deepEqual(h.calls, ["gemini", "gemini"]);
  assert.deepEqual(h.sleeps, [500]);
  assert.deepEqual(h.logs.map((l) => [l.success, l.kind, l.attempt]), [[false, "timeout", 0], [true, null, 1]]);
});

test("repeated server errors pause the provider (threshold 2) and the chain continues", async () => {
  const h = harness({ gemini: [() => status(503)], groq: [() => openai(GOOD)] });
  const r = await runAi(task, { price: 549 }, h.deps);
  assert.equal(r.provider, "groq");
  assert.deepEqual(h.calls, ["gemini", "gemini", "groq"]);
  await runAi(task, { price: 549 }, h.deps);
  assert.deepEqual(h.calls, ["gemini", "gemini", "groq", "groq"], "paused after two failures in a row");
});

test("a rejected key is not retried and pauses the provider for a long time", async () => {
  const h = harness({ gemini: [() => status(403, "API key not valid")], groq: [() => openai(GOOD)] });
  await runAi(task, { price: 549 }, h.deps);
  assert.deepEqual(h.calls, ["gemini", "groq"]);
  h.clock.t += 300_000;
  await runAi(task, { price: 549 }, h.deps);
  assert.equal(h.calls.filter((c) => c === "gemini").length, 1, "still paused after 5 minutes");
  h.clock.t += 400_000;
  await runAi(task, { price: 549 }, h.deps);
  assert.equal(h.calls.filter((c) => c === "gemini").length, 2);
});

test("an answer that fails the checks moves on, is logged, and does not pause the provider", async () => {
  const h = harness({ gemini: [() => gemini("This is an English answer, price 549")], groq: [() => openai("দাম ৳599 মাত্র")], cf: [() => cfReply(GOOD)] });
  const r = await runAi(task, { price: 549 }, h.deps);
  assert.ok(r.ok && r.provider === "cf");
  assert.deepEqual(r.attempts.map((a) => a.kind), ["invalid_output", "invalid_output", undefined]);
  assert.ok(r.attempts[0].detail?.startsWith("not enough Bengali"));
  assert.ok(r.attempts[1].detail?.includes("549 is missing"));
  assert.deepEqual(h.calls, ["gemini", "groq", "cf"], "invalid output is not retried");
  await runAi(task, { price: 549 }, h.deps);
  assert.equal(h.calls.filter((c) => c === "gemini").length, 2, "gemini is still tried next time");
});

test("when every provider fails the template answers, and that is logged", async () => {
  const h = harness({ gemini: [() => status(500)], groq: [() => status(429)], cf: [() => status(401)] });
  const r = await runAi(task, { price: 549 }, h.deps);
  assert.ok(r.ok && r.source === "template" && r.provider === "template" && r.model === null);
  assert.equal(r.text, "ধন্যবাদ, দাম ৳549");
  const last = h.logs[h.logs.length - 1];
  assert.deepEqual([last.provider, last.success], ["template", true]);
  assert.ok(last.error?.includes("failed attempt"));
});

test("no configured provider: the template, with no network call at all", async () => {
  const h = harness({}, { env: {} });
  const r = await runAi(task, { price: 549 }, h.deps);
  assert.ok(r.ok && r.source === "template");
  assert.deepEqual(h.calls, []);
  assert.equal(h.logs[0].error, "no provider is configured");
});

test("if even the template fails the checks the result says so and offers no text", async () => {
  const bad: AiTask<{ price: number }> = { ...task, template: () => "no number here, শুধু বাংলা লেখা" };
  const h = harness({}, { env: {} });
  const r = await runAi(bad, { price: 549 }, h.deps);
  assert.ok(!r.ok && r.source === "none" && r.text === "" && r.value === null);
  assert.ok(r.error?.includes("template failed the checks"));
  assert.equal(h.logs[0].success, false);
});

test("the time budget stops the chain: a slow failure uses it up and the template answers", async () => {
  const h = harness({}, {});
  h.deps.fetchImpl = async () => {
    h.calls.push("x");
    h.clock.t += 24_000;
    return status(504);
  };
  const r = await runAi(task, { price: 549 }, h.deps);
  assert.equal(r.source, "template");
  assert.equal(h.calls.length, 1, "no time left for the others");
});

test("each attempt gets at most the time left in the budget", async () => {
  const timeouts: number[] = [];
  const original = AbortSignal.timeout;
  AbortSignal.timeout = (ms: number) => {
    timeouts.push(ms);
    return original.call(AbortSignal, ms);
  };
  try {
    const h = harness({}, {});
    h.deps.fetchImpl = async () => {
      h.clock.t += 20_000;
      throw Object.assign(new Error("aborted"), { name: "TimeoutError" });
    };
    const r = await runAi(task, { price: 549 }, h.deps);
    assert.equal(r.source, "template");
    assert.equal(timeouts[0], 8000, "full provider timeout while there is time");
    assert.equal(timeouts[1], 25_000 - 20_000 - 500, "the retry gets only what is left");
    assert.equal(timeouts.length, 2, "then the budget is too small for another provider");
  } finally {
    AbortSignal.timeout = original;
  }
});

test("a JSON task returns the parsed value", async () => {
  const jsonTask: AiTask<{ text: string }> = {
    name: "j",
    system: () => "s",
    user: (i) => i.text,
    spec: () => ({ json: { type: "object", required: ["category"], properties: { category: { type: "string", enum: ["price", "stock"] } } } }),
    template: () => '{"category":"stock"}',
  };
  const h = harness({ gemini: [() => gemini('```json\n{"category":"price"}\n```')] });
  const r = await runAi<{ text: string }, { category: string }>(jsonTask, { text: "দাম কত" }, h.deps);
  assert.ok(r.ok && r.source === "provider");
  assert.equal(r.value?.category, "price");
  const fallback = await runAi<{ text: string }, { category: string }>(jsonTask, { text: "x" }, harness({}, { env: {} }).deps);
  assert.equal(fallback.value?.category, "stock");
});

test("a success after trouble closes the breaker and saves that", async () => {
  const h = harness({ gemini: [() => status(500), () => status(500), () => gemini(GOOD)] });
  await runAi(task, { price: 549 }, h.deps);
  const paused = (await h.store.load(["gemini"])).gemini;
  assert.ok(paused.openUntil > h.clock.t);
  h.clock.t += 61_000;
  const r = await runAi(task, { price: 549 }, h.deps);
  assert.equal(r.provider, "gemini");
  assert.deepEqual((await h.store.load(["gemini"])).gemini.failures, 0);
});

test("a broken store or a broken logger never breaks the call", async () => {
  const brokenStore: BreakerStore = { load: async () => { throw new Error("db down"); }, save: async () => { throw new Error("db down"); } };
  const h = harness({ gemini: [() => status(429)], groq: [() => openai(GOOD)] }, { store: brokenStore, log: () => { throw new Error("log down"); } });
  const r = await runAi(task, { price: 549 }, h.deps);
  assert.ok(r.ok && r.provider === "groq");
});

test("secrets are removed from error text and logs", async () => {
  const h = harness({ gemini: [() => status(400, "bad request for key gemini-secret-key")], groq: [() => openai(GOOD)] });
  const r = await runAi(task, { price: 549 }, h.deps);
  assert.ok(!JSON.stringify(r).includes("gemini-secret-key"));
  assert.ok(!JSON.stringify(h.logs).includes("gemini-secret-key"));
  assert.ok(r.attempts[0].detail?.includes("***"));
});

test("a task that cannot build its question returns a failure instead of throwing", async () => {
  const broken: AiTask<{ price: number }> = { ...task, user: () => { throw new Error("no product"); } };
  const r = await runAi(broken, { price: 1 }, harness({}).deps);
  assert.ok(!r.ok && r.error?.includes("no product"));
});
