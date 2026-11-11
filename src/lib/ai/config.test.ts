import assert from "node:assert/strict";
import { test } from "node:test";
import { configuredProviders, defaultAiConfig, parseAiConfig } from "./config";

test("the shipped config has the four providers in the planned order and no warnings", () => {
  const { config, warnings } = parseAiConfig(JSON.parse(JSON.stringify(defaultAiConfig())));
  assert.deepEqual(warnings, []);
  assert.deepEqual(config.providers.map((p) => p.id), ["gemini", "groq", "openrouter", "cloudflare"]);
  assert.deepEqual(defaultAiConfig().providers.map((p) => p.type), ["gemini", "openai", "openai", "cloudflare"]);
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
