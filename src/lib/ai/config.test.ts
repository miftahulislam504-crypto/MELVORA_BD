import assert from "node:assert/strict";
import { test } from "node:test";
import { configuredProviders, defaultAiConfig, parseAiConfig } from "./config";

test("the shipped config lists Gemini, the Groq pool (each key with two models), OpenRouter and Cloudflare, with no warnings", () => {
  const { config, warnings } = parseAiConfig(JSON.parse(JSON.stringify(defaultAiConfig())));
  assert.deepEqual(warnings, []);
  assert.deepEqual(config.providers.map((p) => p.id), ["gemini", "groq", "groq-20b", "groq2", "groq2-20b", "groq3", "groq3-20b", "openrouter", "cloudflare"]);
  assert.deepEqual(defaultAiConfig().providers.map((p) => p.type), ["gemini", "openai", "openai", "openai", "openai", "openai", "openai", "openai", "cloudflare"]);
});

test("Groq limits are counted per model and per account, so each key gets two different models and the keys are separate entries", () => {
  const groq = defaultAiConfig().providers.filter((p) => p.id.startsWith("groq"));
  assert.deepEqual(groq.map((p) => [p.keyEnv[0], p.model]), [
    ["GROQ_API_KEY", "openai/gpt-oss-120b"],
    ["GROQ_API_KEY", "openai/gpt-oss-20b"],
    ["GROQ_API_KEY_2", "openai/gpt-oss-120b"],
    ["GROQ_API_KEY_2", "openai/gpt-oss-20b"],
    ["GROQ_API_KEY_3", "openai/gpt-oss-120b"],
    ["GROQ_API_KEY_3", "openai/gpt-oss-20b"],
  ]);
  assert.ok(groq.every((p) => p.extraBody?.reasoning_effort === "low"), "low reasoning effort keeps answers short and saves tokens");
});

test("only the Groq entries whose key is set are used", () => {
  const config = defaultAiConfig();
  assert.deepEqual(configuredProviders(config, { GROQ_API_KEY: "k1" }).map((p) => p.id), ["groq", "groq-20b"]);
  assert.deepEqual(configuredProviders(config, { GROQ_API_KEY: "k1", GROQ_API_KEY_3: "k3" }).map((p) => p.id), ["groq", "groq-20b", "groq3", "groq3-20b"]);
  assert.deepEqual(configuredProviders(config, {}), []);
});

test("a broken provider entry is skipped with a warning and the others still load", () => {
  const { config, warnings } = parseAiConfig({
    providers: [
      { id: "ok", type: "gemini", model: "m", keyEnv: ["A_KEY"] },
      { id: "Bad Id", type: "gemini", model: "m", keyEnv: ["A_KEY"] },
      { id: "notype", type: "other", model: "m", keyEnv: ["A_KEY"] },
      { id: "nomodel", type: "gemini", model: " ", keyEnv: ["A_KEY"] },
      { id: "nokey", type: "gemini", model: "m", keyEnv: [] },
      { id: "nobase", type: "openai", model: "m", keyEnv: ["A_KEY"] },
      { id: "cf", type: "cloudflare", model: "m", keyEnv: ["ONLY_ONE"] },
      { id: "ok", type: "gemini", model: "m", keyEnv: ["A_KEY"] },
      "nonsense",
    ],
  });
  assert.deepEqual(config.providers.map((p) => p.id), ["ok"]);
  assert.equal(warnings.length, 8);
});

test("numbers outside the allowed range fall back to the defaults", () => {
  const { config } = parseAiConfig({ budgetMs: 5, breaker: { failureThreshold: 0, cooldownMs: "x" }, providers: [{ id: "g", type: "gemini", model: "m", keyEnv: ["K"], timeoutMs: 99, retries: 9 }] });
  assert.equal(config.budgetMs, 25_000);
  assert.equal(config.breaker.failureThreshold, 3);
  assert.equal(config.breaker.cooldownMs, 300_000);
  assert.equal(config.providers[0].timeoutMs, 12_000);
  assert.equal(config.providers[0].retries, 1);
});

test("an empty or missing config leaves only the template and says so", () => {
  for (const input of [null, {}, { providers: "x" }]) {
    const { config, warnings } = parseAiConfig(input);
    assert.equal(config.providers.length, 0);
    assert.ok(warnings.some((w) => w.includes("template")));
  }
});

test("a provider is used only when it is switched on and every variable is set", () => {
  const { config } = parseAiConfig({
    providers: [
      { id: "gemini", type: "gemini", model: "m", keyEnv: ["GEMINI_API_KEY"] },
      { id: "off", type: "gemini", model: "m", keyEnv: ["GEMINI_API_KEY"], enabled: false },
      { id: "cf", type: "cloudflare", model: "m", keyEnv: ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AI_TOKEN"] },
    ],
  });
  assert.deepEqual(configuredProviders(config, { GEMINI_API_KEY: "k", CLOUDFLARE_ACCOUNT_ID: "a" }).map((p) => p.id), ["gemini"]);
  assert.deepEqual(configuredProviders(config, { GEMINI_API_KEY: "", CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_AI_TOKEN: "t" }).map((p) => p.id), ["cf"]);
  assert.deepEqual(configuredProviders(config, {}), []);
});
