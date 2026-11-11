import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyGraph, classifyTelegram, publishTo, redactSecrets } from "./publishers";
import type { Env, PublishInput } from "./types";

const ENV: Env = { TELEGRAM_BOT_TOKEN: "123456:SECRET-TOKEN", TELEGRAM_CHANNEL_ID: "@mixshop", META_PAGE_ID: "111", META_PAGE_ACCESS_TOKEN: "EAAB-secret-page-token", META_IG_USER_ID: "222", TELEGRAM_API_BASE: "https://tg.test", META_GRAPH_BASE: "https://graph.test", META_GRAPH_VERSION: "v99.0" };
const INPUT: PublishInput = { caption: "ক্যাপশন ৳549", imageUrl: "https://cdn.test/p.jpg" };

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown; isForm: boolean };
type Step = Response | Error | ((call: Call) => Response | Error);

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** A fetch that answers from a list, in order, and remembers what it was asked. */
function fake(steps: Step[]) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    const isForm = init?.body instanceof FormData;
    const call: Call = { url, method: init?.method ?? "GET", headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>)), body: isForm ? init?.body : typeof init?.body === "string" ? JSON.parse(init.body) : init?.body, isForm };
    calls.push(call);
    const step = steps.shift();
    if (!step) throw new Error(`unexpected request ${url}`);
    const out = typeof step === "function" ? step(call) : step;
    if (out instanceof Error) throw out;
    return out;
  };
  return { fetchImpl, calls };
}

const timeoutError = () => Object.assign(new Error("timed out"), { name: "TimeoutError" });
const refused = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
const reset = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
const noSleep = async () => {};

describe("Telegram", () => {
  it("posts the picture by address and returns the message link", async () => {
    const f = fake([json(200, { ok: true, result: { message_id: 77, chat: { username: "mixshop" } } })]);
    const r = await publishTo("telegram", INPUT, { env: ENV, fetchImpl: f.fetchImpl });
    assert.deepEqual(r, { ok: true, externalId: "77", url: "https://t.me/mixshop/77" });
    assert.equal(f.calls[0].url, "https://tg.test/bot123456:SECRET-TOKEN/sendPhoto");
    assert.deepEqual(f.calls[0].body, { chat_id: "@mixshop", photo: "https://cdn.test/p.jpg", caption: "ক্যাপশন ৳549" });
  });

  it("uploads the bytes when it has them", async () => {
    const f = fake([json(200, { ok: true, result: { message_id: 5 } })]);
    const r = await publishTo("telegram", { ...INPUT, imageBytes: new Uint8Array([1, 2, 3]) }, { env: ENV, fetchImpl: f.fetchImpl });
    assert.equal(r.ok, true);
    assert.equal(f.calls[0].isForm, true);
    const form = f.calls[0].body as FormData;
    assert.equal(form.get("chat_id"), "@mixshop");
    assert.equal(form.get("caption"), "ক্যাপশন ৳549");
    assert.ok(form.get("photo") instanceof Blob);
  });

  it("builds a link for a private channel id", async () => {
    const f = fake([json(200, { ok: true, result: { message_id: 9 } })]);
    const r = await publishTo("telegram", INPUT, { env: { ...ENV, TELEGRAM_CHANNEL_ID: "-1001234567890" }, fetchImpl: f.fetchImpl });
    assert.equal(r.ok && r.url, "https://t.me/c/1234567890/9");
  });

  it("waits as long as Telegram asks on 429 and may retry", async () => {
    const f = fake([json(429, { ok: false, description: "Too Many Requests: retry after 17", parameters: { retry_after: 17 } })]);
    const r = await publishTo("telegram", INPUT, { env: ENV, fetchImpl: f.fetchImpl });
    assert.equal(r.ok, false);
    if (!r.ok) assert.deepEqual([r.kind, r.retryable, r.retryAfterMs], ["rate_limit", true, 17_000]);
  });

  it("does not retry a bad token, a bot that may not post, or a refused post", async () => {
    for (const [status, kind] of [[401, "auth"], [404, "auth"], [403, "auth"], [400, "rejected"]] as const) {
      const f = fake([json(status, { ok: false, description: "nope" })]);
      const r = await publishTo("telegram", INPUT, { env: ENV, fetchImpl: f.fetchImpl });
      assert.equal(r.ok, false);
      if (!r.ok) assert.deepEqual([r.kind, r.retryable], [kind, false], `status ${status}`);
    }
  });

  it("retries a server error", async () => {
    const r = await publishTo("telegram", INPUT, { env: ENV, fetchImpl: fake([json(502, { ok: false, description: "Bad Gateway" })]).fetchImpl });
    assert.equal(!r.ok && r.kind, "server");
    assert.equal(!r.ok && r.retryable, true);
  });

  it("calls a lost answer uncertain and never retries it", async () => {
    for (const err of [timeoutError(), reset()]) {
      const r = await publishTo("telegram", INPUT, { env: ENV, fetchImpl: fake([err]).fetchImpl });
      assert.equal(!r.ok && r.kind, "uncertain");
      assert.equal(!r.ok && r.retryable, false);
    }
  });

  it("retries when the connection never opened", async () => {
    const r = await publishTo("telegram", INPUT, { env: ENV, fetchImpl: fake([refused()]).fetchImpl });
    assert.equal(!r.ok && r.kind, "network");
    assert.equal(!r.ok && r.retryable, true);
  });

  it("treats an answer without a message id as uncertain", async () => {
    const r = await publishTo("telegram", INPUT, { env: ENV, fetchImpl: fake([json(200, { ok: true, result: {} })]).fetchImpl });
    assert.equal(!r.ok && r.kind, "uncertain");
  });
});

describe("Facebook", () => {
  it("posts the picture with the token in a header, not the address", async () => {
    const f = fake([json(200, { id: "9001", post_id: "111_9002" })]);
    const r = await publishTo("facebook", INPUT, { env: ENV, fetchImpl: f.fetchImpl });
    assert.deepEqual(r, { ok: true, externalId: "111_9002", url: "https://www.facebook.com/111_9002" });
    assert.equal(f.calls[0].url, "https://graph.test/v99.0/111/photos");
    assert.equal(f.calls[0].headers.Authorization, "Bearer EAAB-secret-page-token");
    assert.ok(!f.calls[0].url.includes("EAAB"));
    assert.deepEqual(f.calls[0].body, { url: "https://cdn.test/p.jpg", caption: "ক্যাপশন ৳549", published: true });
  });

  it("sorts Meta's error codes", () => {
    const reply = (status: number, code: number, sub?: number) => ({ status, retryAfterHeader: null, body: { error: { message: "m", code, error_subcode: sub, fbtrace_id: "T1" } } });
    const k = (status: number, code: number, sub?: number) => {
      const f = classifyGraph(reply(status, code, sub));
      return [f.kind, f.retryable];
    };
    assert.deepEqual(k(400, 190), ["auth", false]);
    assert.deepEqual(k(403, 200), ["auth", false]);
    assert.deepEqual(k(400, 10), ["auth", false]);
    assert.deepEqual(k(400, 4), ["rate_limit", true]);
    assert.deepEqual(k(400, 17), ["rate_limit", true]);
    assert.deepEqual(k(400, 80002), ["rate_limit", true]);
    assert.deepEqual(k(400, 368), ["rejected", false]);
    assert.deepEqual(k(400, 100), ["rejected", false]);
    assert.deepEqual(k(500, 2), ["server", true]);
    assert.deepEqual(k(503, 0), ["server", true]);
    assert.deepEqual(k(400, 9004, 2207052), ["network", true]);
    assert.deepEqual(k(429, 0), ["rate_limit", true]);
  });

  it("includes the trace id so Meta support can find the call", async () => {
    const f = fake([json(400, { error: { message: "Invalid parameter", code: 100, fbtrace_id: "ABC123" } })]);
    const r = await publishTo("facebook", INPUT, { env: ENV, fetchImpl: f.fetchImpl });
    assert.ok(!r.ok && r.message.includes("trace ABC123"));
  });

  it("calls a timeout uncertain", async () => {
    const r = await publishTo("facebook", INPUT, { env: ENV, fetchImpl: fake([timeoutError()]).fetchImpl });
    assert.equal(!r.ok && r.kind, "uncertain");
  });
});

describe("Instagram", () => {
  const container = () => json(200, { id: "C1" });
  const status = (code: string, extra: Record<string, unknown> = {}) => json(200, { id: "C1", status_code: code, ...extra });

  it("makes a container, waits until it is ready, publishes, and returns the link", async () => {
    const f = fake([container(), status("IN_PROGRESS"), status("FINISHED"), json(200, { id: "M1" }), json(200, { id: "M1", permalink: "https://www.instagram.com/p/XYZ/" })]);
    const r = await publishTo("instagram", INPUT, { env: ENV, fetchImpl: f.fetchImpl, sleep: noSleep });
    assert.deepEqual(r, { ok: true, externalId: "M1", url: "https://www.instagram.com/p/XYZ/" });
    assert.equal(f.calls[0].url, "https://graph.test/v99.0/222/media");
    assert.deepEqual(f.calls[0].body, { image_url: "https://cdn.test/p.jpg", caption: "ক্যাপশন ৳549" });
    assert.match(f.calls[1].url, /\/C1\?fields=status_code,status$/);
    assert.equal(f.calls[3].url, "https://graph.test/v99.0/222/media_publish");
    assert.deepEqual(f.calls[3].body, { creation_id: "C1" });
  });

  it("still succeeds when the link cannot be read", async () => {
    const f = fake([container(), status("FINISHED"), json(200, { id: "M1" }), json(500, { error: { message: "x", code: 1 } })]);
    const r = await publishTo("instagram", INPUT, { env: ENV, fetchImpl: f.fetchImpl, sleep: noSleep });
    assert.deepEqual(r, { ok: true, externalId: "M1", url: null });
  });

  it("gives up on a picture Instagram cannot process, without retry", async () => {
    const f = fake([container(), status("ERROR", { status: "Error: Media upload has failed" })]);
    const r = await publishTo("instagram", INPUT, { env: ENV, fetchImpl: f.fetchImpl, sleep: noSleep });
    assert.equal(!r.ok && r.kind, "rejected");
    assert.equal(!r.ok && r.retryable, false);
    assert.equal(f.calls.length, 2, "nothing was published");
  });

  it("may retry when the picture is still being fetched after the last check", async () => {
    const f = fake([container(), ...Array.from({ length: 6 }, () => status("IN_PROGRESS"))]);
    const r = await publishTo("instagram", INPUT, { env: ENV, fetchImpl: f.fetchImpl, sleep: noSleep });
    assert.equal(!r.ok && r.kind, "timeout");
    assert.equal(!r.ok && r.retryable, true);
    assert.equal(f.calls.every((c) => !c.url.endsWith("media_publish")), true);
  });

  it("keeps asking when a status check fails once", async () => {
    const f = fake([container(), timeoutError(), status("FINISHED"), json(200, { id: "M1" }), json(200, { permalink: "u" })]);
    const r = await publishTo("instagram", INPUT, { env: ENV, fetchImpl: f.fetchImpl, sleep: noSleep });
    assert.equal(r.ok, true);
  });

  it("stops at once for a bad token while making the container", async () => {
    const f = fake([json(400, { error: { message: "Error validating access token", code: 190, error_subcode: 463 } })]);
    const r = await publishTo("instagram", INPUT, { env: ENV, fetchImpl: f.fetchImpl, sleep: noSleep });
    assert.equal(!r.ok && r.kind, "auth");
    assert.equal(f.calls.length, 1);
  });

  it("may retry a failure while making the container (nothing is visible yet)", async () => {
    const r = await publishTo("instagram", INPUT, { env: ENV, fetchImpl: fake([timeoutError()]).fetchImpl, sleep: noSleep });
    assert.equal(!r.ok && r.kind, "timeout");
    assert.equal(!r.ok && r.retryable, true);
  });

  it("calls a lost or failing publish step uncertain, because the post may be live", async () => {
    for (const last of [timeoutError(), json(500, { error: { message: "Unexpected error", code: 2 } })]) {
      const f = fake([container(), status("FINISHED"), last]);
      const r = await publishTo("instagram", INPUT, { env: ENV, fetchImpl: f.fetchImpl, sleep: noSleep });
      assert.equal(!r.ok && r.kind, "uncertain");
      assert.equal(!r.ok && r.retryable, false);
    }
  });

  it("does not call an error at the publish step uncertain when Meta clearly refused", async () => {
    const f = fake([container(), status("FINISHED"), json(400, { error: { message: "Application request limit reached", code: 4 } })]);
    const r = await publishTo("instagram", INPUT, { env: ENV, fetchImpl: f.fetchImpl, sleep: noSleep });
    assert.equal(!r.ok && r.kind, "rate_limit");
  });
});

describe("shared behaviour", () => {
  it("names the missing variables and does not call out", async () => {
    const f = fake([]);
    const r = await publishTo("instagram", INPUT, { env: { META_PAGE_ACCESS_TOKEN: "x" }, fetchImpl: f.fetchImpl });
    assert.equal(!r.ok && r.kind, "not_configured");
    assert.ok(!r.ok && r.message.includes("META_IG_USER_ID"));
    assert.equal(f.calls.length, 0);
  });

  it("removes tokens from error text", async () => {
    const f = fake([json(400, { ok: false, description: "bad token 123456:SECRET-TOKEN in request" })]);
    const r = await publishTo("telegram", INPUT, { env: ENV, fetchImpl: f.fetchImpl });
    assert.ok(!r.ok && !r.message.includes("SECRET-TOKEN") && r.message.includes("***"));
    assert.ok(!redactSecrets("EAAB-secret-page-token is bad", ENV).includes("EAAB"));
  });

  it("Telegram 429 without a parameter falls back to the Retry-After header", () => {
    const f = classifyTelegram({ status: 429, body: { ok: false, description: "slow down" }, retryAfterHeader: 9000 });
    assert.equal(f.retryAfterMs, 9000);
  });

  it("never throws, whatever the transport does", async () => {
    const r = await publishTo("facebook", INPUT, { env: ENV, fetchImpl: async () => { throw "weird"; } });
    assert.equal(r.ok, false);
  });
});
