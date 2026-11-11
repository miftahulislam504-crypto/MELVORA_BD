import assert from "node:assert/strict";
import { test } from "node:test";
import { CLOSED, MemoryBreakerStore, isOpen, recordFailure, recordSuccess } from "./breaker";
import { DEFAULT_BREAKER } from "./config";

const cfg = { ...DEFAULT_BREAKER, failureThreshold: 3, cooldownMs: 60_000, rateLimitCooldownMs: 30_000, authCooldownMs: 600_000, maxCooldownMs: 600_000 };
const T = 1_000_000;

test("a closed breaker lets calls through, an open one blocks until the pause ends", () => {
  assert.equal(isOpen(undefined, T), false);
  assert.equal(isOpen(CLOSED(T), T), false);
  const open = { ...CLOSED(T), openUntil: T + 5000 };
  assert.equal(isOpen(open, T), true);
  assert.equal(isOpen(open, T + 5000), false);
});

test("a rate limit pauses at once: the wait the provider asked for, at least 5 s, else the default", () => {
  assert.equal(recordFailure(undefined, "rate_limit", "429", 20_000, T, cfg).openUntil, T + 20_000);
  assert.equal(recordFailure(undefined, "rate_limit", "429", 500, T, cfg).openUntil, T + 5000);
  assert.equal(recordFailure(undefined, "rate_limit", "429", undefined, T, cfg).openUntil, T + 30_000);
  assert.equal(recordFailure(undefined, "rate_limit", "429", 99_999_999, T, cfg).openUntil, T + cfg.maxCooldownMs);
});

test("a rate limit that keeps coming back waits longer each time, up to the cap", () => {
  let state = recordFailure(undefined, "rate_limit", "429", undefined, T, cfg);
  const waits = [state.openUntil - T];
  for (let i = 0; i < 8; i++) {
    state = recordFailure(state, "rate_limit", "429", undefined, T, cfg);
    waits.push(state.openUntil - T);
  }
  assert.deepEqual(waits.slice(0, 4), [30_000, 60_000, 120_000, 240_000]);
  assert.equal(waits[waits.length - 1], cfg.maxCooldownMs);
});

test("timeouts and server errors only pause after the threshold, then pause longer each time", () => {
  let s = recordFailure(undefined, "timeout", "slow", undefined, T, cfg);
  assert.equal(s.openUntil, 0);
  s = recordFailure(s, "server", "HTTP 500", undefined, T, cfg);
  assert.equal(s.openUntil, 0);
  assert.equal(s.failures, 2);
  s = recordFailure(s, "network", "down", undefined, T, cfg);
  assert.equal(s.openUntil, T + 60_000);
  s = recordFailure(s, "timeout", "slow", undefined, T, cfg);
  assert.equal(s.openUntil, T + 120_000);
});

test("a rejected key, a missing model or an empty balance pause for the long time at once", () => {
  for (const kind of ["auth", "config", "quota"] as const) {
    const s = recordFailure(undefined, kind, "HTTP 401", undefined, T, cfg);
    assert.equal(s.openUntil, T + cfg.authCooldownMs, kind);
    assert.equal(s.lastKind, kind);
  }
});

test("a blocked answer or invalid output says nothing about the provider's health", () => {
  const before = recordFailure(undefined, "timeout", "slow", undefined, T, cfg);
  for (const kind of ["blocked", "invalid_output"] as const) assert.equal(recordFailure(before, kind, "x", undefined, T, cfg), before);
});

test("the last error is kept (cut short) and a success clears everything", () => {
  const s = recordFailure(undefined, "timeout", "e".repeat(500), undefined, T, cfg);
  assert.equal(s.lastError?.length, 200);
  assert.deepEqual(recordSuccess(T + 1), { failures: 0, openUntil: 0, updatedAt: T + 1 });
});

test("the memory store keeps copies, so a caller cannot change the stored state by accident", async () => {
  const store = new MemoryBreakerStore();
  await store.save("a", { failures: 2, openUntil: 0, updatedAt: T });
  const loaded = await store.load(["a", "b"]);
  assert.deepEqual(Object.keys(loaded), ["a"]);
  loaded.a.failures = 99;
  assert.equal((await store.load(["a"])).a.failures, 2);
});
