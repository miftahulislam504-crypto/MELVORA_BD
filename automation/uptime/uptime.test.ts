import assert from "node:assert/strict";
import { test } from "node:test";
import { alertText, decide, describeDuration, readState, type UptimeState } from "./logic";
import { judgeHealth, judgeHome, probeSite } from "./probe";

const T0 = new Date("2026-11-10T10:07:00Z");
const hoursLater = (h: number) => new Date(T0.getTime() + h * 3_600_000);
const up = { ok: true, reason: "" };
const down = { ok: false, reason: "health check answered HTTP 503" };
const clean: UptimeState = { down_since: null, last_alert_at: null };

test("healthy and was healthy: nothing to say", () => {
  assert.deepEqual(decide(clean, up, T0), { alert: null, next: clean });
});

test("the first failure alerts once and remembers when it started", () => {
  const d = decide(clean, down, T0);
  assert.equal(d.alert, "down");
  assert.deepEqual(d.next, { down_since: T0.toISOString(), last_alert_at: T0.toISOString() });
});

test("while down, no repeat for 6 hours, then a reminder", () => {
  const state = { down_since: T0.toISOString(), last_alert_at: T0.toISOString() };
  assert.equal(decide(state, down, hoursLater(0.25)).alert, null);
  assert.equal(decide(state, down, hoursLater(5.9)).alert, null);
  const reminder = decide(state, down, hoursLater(6));
  assert.equal(reminder.alert, "still_down");
  assert.equal(reminder.next?.down_since, T0.toISOString(), "down_since stays");
  assert.equal(reminder.next?.last_alert_at, hoursLater(6).toISOString());
});

test("coming back sends one message and clears the memory", () => {
  const state = { down_since: T0.toISOString(), last_alert_at: T0.toISOString() };
  assert.deepEqual(decide(state, up, hoursLater(2)), { alert: "recovered", next: clean });
  assert.equal(decide(decide(state, up, hoursLater(2)).next, up, hoursLater(2.25)).alert, null);
});

test("when the memory cannot be read, a down alert goes out at most once every 3 hours", () => {
  const at = (h: number, m: number) => new Date(Date.UTC(2026, 10, 10, h, m));
  assert.equal(decide(null, down, at(9, 5)).alert, "down");
  assert.equal(decide(null, down, at(9, 20)).alert, null);
  assert.equal(decide(null, down, at(10, 5)).alert, null);
  assert.equal(decide(null, down, at(12, 14)).alert, "down");
  assert.equal(decide(null, up, at(9, 5)).alert, null);
  assert.equal(decide(null, down, at(9, 5)).next, null);
});

test("readState keeps only valid dates", () => {
  assert.deepEqual(readState(null), clean);
  assert.deepEqual(readState({ down_since: "nonsense", last_alert_at: 5 }), clean);
  assert.deepEqual(readState({ down_since: "2026-11-10T10:00:00Z", last_alert_at: "2026-11-10T11:00:00Z" }), { down_since: "2026-11-10T10:00:00Z", last_alert_at: "2026-11-10T11:00:00Z" });
});

test("the messages say what is wrong and for how long", () => {
  const state = { down_since: T0.toISOString(), last_alert_at: T0.toISOString() };
  assert.match(alertText("down", "https://shop.example", down, state, T0), /not working: health check answered HTTP 503/);
  assert.match(alertText("still_down", "https://shop.example", down, state, hoursLater(6)), /STILL not working \(down for 6 h 0 min\)/);
  assert.match(alertText("recovered", "https://shop.example", up, state, hoursLater(2)), /back up after 2 h 0 min/);
  assert.equal(describeDuration(T0.toISOString(), hoursLater(0.5)), "30 min");
  assert.equal(describeDuration(T0.toISOString(), hoursLater(72)), "3 days");
});

test("health is judged on status, JSON and the database flag", () => {
  assert.equal(judgeHealth({ status: 200, body: '{"ok":true,"database":true}' }).ok, true);
  assert.equal(judgeHealth({ status: 200, body: '{"ok":true}' }).ok, false);
  assert.equal(judgeHealth({ status: 503, body: '{"ok":false,"database":false}' }).reason, "health check answered HTTP 503");
  assert.equal(judgeHealth({ status: 200, body: "<html>" }).reason, "health check did not return JSON");
  assert.equal(judgeHealth({ error: "could not connect" }).reason, "health check: could not connect");
  assert.equal(judgeHome({ status: 200, body: "" }).ok, true);
  assert.equal(judgeHome({ status: 500, body: "" }).reason, "home page answered HTTP 500");
});

const fakeFetch = (routes: Record<string, () => { status: number; body: string } | "throw">, calls: string[] = []): typeof fetch =>
  (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const result = routes[new URL(url).pathname]();
    if (result === "throw") throw new Error("down");
    return new Response(result.body, { status: result.status });
  }) as typeof fetch;

test("probeSite passes when health and home both work", async () => {
  const calls: string[] = [];
  const result = await probeSite({ siteUrl: "https://shop.example/", sleep: async () => undefined, fetchFn: fakeFetch({ "/api/health": () => ({ status: 200, body: '{"ok":true,"database":true}' }), "/": () => ({ status: 200, body: "hi" }) }, calls) });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ["https://shop.example/api/health", "https://shop.example/"]);
});

test("probeSite retries a failure and recovers if the second try works", async () => {
  let n = 0;
  const result = await probeSite({
    siteUrl: "https://shop.example",
    sleep: async () => undefined,
    fetchFn: fakeFetch({ "/api/health": () => (++n === 1 ? { status: 503, body: "{}" } : { status: 200, body: '{"ok":true,"database":true}' }), "/": () => ({ status: 200, body: "hi" }) }),
  });
  assert.equal(result.ok, true);
  assert.equal(n, 2);
});

test("probeSite reports the last reason after all tries fail", async () => {
  let slept = 0;
  const result = await probeSite({ siteUrl: "https://shop.example", attempts: 3, sleep: async () => void slept++, fetchFn: fakeFetch({ "/api/health": () => "throw", "/": () => ({ status: 200, body: "" }) }) });
  assert.deepEqual(result, { ok: false, reason: "health check: could not connect" });
  assert.equal(slept, 2);
  const homeDown = await probeSite({ siteUrl: "https://shop.example", attempts: 1, sleep: async () => undefined, fetchFn: fakeFetch({ "/api/health": () => ({ status: 200, body: '{"ok":true,"database":true}' }), "/": () => ({ status: 500, body: "" }) }) });
  assert.equal(homeDown.reason, "home page answered HTTP 500");
});
