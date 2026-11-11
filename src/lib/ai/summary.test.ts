import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAiConfig } from "./config";
import { summarizeAi, type RunRow, type StateRow } from "./summary";

const { config } = parseAiConfig({
  providers: [
    { id: "gemini", type: "gemini", model: "g1", keyEnv: ["GEMINI_API_KEY"] },
    { id: "groq", type: "openai", baseUrl: "https://groq.test/v1", model: "q1", keyEnv: ["GROQ_API_KEY"] },
    { id: "cf", type: "cloudflare", model: "@cf/m", keyEnv: ["CF_ACCOUNT", "CF_TOKEN"] },
    { id: "spare", type: "gemini", model: "g2", keyEnv: ["GEMINI_API_KEY"], enabled: false },
  ],
});
const NOW = Date.parse("2026-11-09T12:00:00Z");
const run = (provider: string, success: boolean, ms: number | null, extra: Partial<RunRow> = {}): RunRow => ({ created_at: "2026-11-09T11:00:00Z", task: "caption", provider, model: null, success, latency_ms: ms, error: success ? null : "boom", kind: success ? null : "timeout", ...extra });

test("each provider gets a status: ready, paused, no key, or switched off", () => {
  const states: StateRow[] = [{ provider: "gemini", failures: 2, open_until: "2026-11-09T12:10:00Z", last_kind: "rate_limit", last_error: "HTTP 429" }];
  const o = summarizeAi({ config, env: { GEMINI_API_KEY: "k", GROQ_API_KEY: "k", CF_ACCOUNT: "a" }, states, runs: [], now: NOW });
  assert.deepEqual(o.providers.map((p) => [p.id, p.status]), [["gemini", "paused"], ["groq", "ready"], ["cf", "no_key"], ["spare", "off"]]);
  assert.equal(o.providers[0].pausedUntil, "2026-11-09T12:10:00.000Z");
  assert.equal(o.providers[0].lastError, "HTTP 429");
  assert.deepEqual(o.providers[2].missingEnv, ["CF_TOKEN"], "names only, never values");
  assert.ok(!JSON.stringify(o).includes('"k"'));
});

test("a pause that already ended shows the provider as ready", () => {
  const states: StateRow[] = [{ provider: "gemini", failures: 3, open_until: "2026-11-09T11:59:00Z", last_kind: "server", last_error: "HTTP 500" }];
  const o = summarizeAi({ config, env: { GEMINI_API_KEY: "k" }, states, runs: [], now: NOW });
  assert.equal(o.providers[0].status, "ready");
  assert.equal(o.providers[0].pausedUntil, null);
});

test("calls, successes, failures and the average time (successful calls only) are counted per provider", () => {
  const runs = [run("gemini", true, 1000), run("gemini", true, 2000), run("gemini", false, 9000), run("groq", true, 500), run("template", true, 1), run("template", false, 1)];
  const o = summarizeAi({ config, env: { GEMINI_API_KEY: "k", GROQ_API_KEY: "k" }, states: [], runs, now: NOW });
  assert.deepEqual([o.providers[0].calls, o.providers[0].ok, o.providers[0].failed, o.providers[0].avgMs], [3, 2, 1, 1500]);
  assert.deepEqual([o.providers[1].calls, o.providers[1].avgMs], [1, 500]);
  assert.deepEqual([o.providers[2].calls, o.providers[2].avgMs], [0, null]);
  assert.deepEqual(o.template, { used: 1, failed: 1 });
});

test("only the newest 30 calls are listed, in the order given, and config warnings are passed on", () => {
  const runs = Array.from({ length: 45 }, (_, i) => run("gemini", true, 100, { task: `t${i}` }));
  const o = summarizeAi({ config, env: {}, states: [], runs, now: NOW, warnings: ["x skipped"] });
  assert.equal(o.recent.length, 30);
  assert.equal(o.recent[0].task, "t0");
  assert.deepEqual(o.warnings, ["x skipped"]);
  assert.equal(o.providers[0].calls, 45, "totals use every row, not just the listed ones");
});
