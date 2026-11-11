import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { replyToComment, sendMessengerMessage } from "./graph";
import { BOT_METADATA, type Env, type FetchLike } from "./types";

const TOKEN = "EAAB-secret-page-token-1234567890";
const ENV: Env = { META_PAGE_ACCESS_TOKEN: TOKEN };

interface Seen {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function fake(status: number, body: unknown, headers: Record<string, string> = {}): { fetchImpl: FetchLike; seen: Seen[] } {
  const seen: Seen[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    seen.push({ url, headers: (init?.headers ?? {}) as Record<string, string>, body: JSON.parse(String(init?.body ?? "{}")) });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
  };
  return { fetchImpl, seen };
}
const broken = (error: unknown): FetchLike => async () => {
  throw error;
};
const meta = (code: number, sub?: number, message = "x") => ({ error: { message, type: "OAuthException", code, ...(sub ? { error_subcode: sub } : {}), fbtrace_id: "T1" } });

describe("sendMessengerMessage", () => {
  it("sends a RESPONSE message with the bot mark, quick replies cut to Meta's limits, and the token in a header", async () => {
    const { fetchImpl, seen } = fake(200, { recipient_id: "U1", message_id: "m_out_1" });
    const quickReplies = Array.from({ length: 15 }, (_, i) => ({ title: `বিকল্প নম্বর ${i + 1} অনেক লম্বা নাম`, payload: `P${i}` }));
    const r = await sendMessengerMessage("U1", { text: "হ্যালো", quickReplies }, { env: ENV, fetchImpl });
    assert.deepEqual(r, { ok: true, id: "m_out_1" });
    assert.match(seen[0].url, /^https:\/\/graph\.facebook\.com\/v26\.0\/me\/messages$/);
    assert.equal(seen[0].headers.Authorization, `Bearer ${TOKEN}`);
    assert.ok(!seen[0].url.includes(TOKEN) && !JSON.stringify(seen[0].body).includes(TOKEN), "the token is never in the address or the body");
    const body = seen[0].body as { recipient: { id: string }; messaging_type: string; message: { text: string; metadata: string; quick_replies: { title: string }[] } };
    assert.deepEqual([body.recipient.id, body.messaging_type, body.message.metadata], ["U1", "RESPONSE", BOT_METADATA]);
    assert.equal(body.message.quick_replies.length, 13);
    assert.ok(body.message.quick_replies.every((q) => q.title.length <= 20));
  });

  it("the Graph version and base address can be changed from the environment", async () => {
    const { fetchImpl, seen } = fake(200, { message_id: "m" });
    await sendMessengerMessage("U1", { text: "x" }, { env: { ...ENV, META_GRAPH_VERSION: "v27.0", META_GRAPH_BASE: "http://127.0.0.1:9999/" }, fetchImpl });
    assert.equal(seen[0].url, "http://127.0.0.1:9999/v27.0/me/messages");
  });

  it("no token: nothing is sent", async () => {
    const { fetchImpl, seen } = fake(200, {});
    const r = await sendMessengerMessage("U1", { text: "x" }, { env: {}, fetchImpl });
    assert.ok(!r.ok && r.kind === "not_configured" && !r.retryable);
    assert.equal(seen.length, 0);
  });

  it("sorts failures: window closed, unavailable, development mode, expired token, rate limit, server error", async () => {
    const cases: [number, unknown, string, boolean][] = [
      [400, meta(10, 2018278, "outside of allowed window"), "window_closed", false],
      [400, meta(551, 1545041), "unavailable", false],
      [400, meta(200, 2018028), "auth", false],
      [400, meta(190), "auth", false],
      [400, meta(4), "rate_limit", true],
      [429, {}, "rate_limit", true],
      [500, meta(2), "server", true],
      [400, meta(100, 33), "rejected", false],
    ];
    for (const [status, body, kind, retryable] of cases) {
      const { fetchImpl } = fake(status, body);
      const r = await sendMessengerMessage("U1", { text: "x" }, { env: ENV, fetchImpl });
      assert.ok(!r.ok && r.kind === kind && r.retryable === retryable, `${JSON.stringify(body)} -> ${JSON.stringify(r)}`);
    }
  });

  it("a lost answer is uncertain and never retried; a refused connection is safe to retry", async () => {
    const lost = await sendMessengerMessage("U1", { text: "x" }, { env: ENV, fetchImpl: broken(Object.assign(new Error("timeout"), { name: "TimeoutError" })) });
    assert.ok(!lost.ok && lost.kind === "uncertain" && !lost.retryable);
    const cut = await sendMessengerMessage("U1", { text: "x" }, { env: ENV, fetchImpl: broken(new Error("socket hang up")) });
    assert.ok(!cut.ok && cut.kind === "uncertain");
    const refused = await sendMessengerMessage("U1", { text: "x" }, { env: ENV, fetchImpl: broken(Object.assign(new Error("x"), { cause: { code: "ECONNREFUSED" } })) });
    assert.ok(!refused.ok && refused.kind === "network" && refused.retryable);
  });

  it("a success without a message id is uncertain, and secrets never appear in an error", async () => {
    const { fetchImpl } = fake(200, {});
    const r = await sendMessengerMessage("U1", { text: "x" }, { env: ENV, fetchImpl });
    assert.ok(!r.ok && r.kind === "uncertain");
    const leaky = fake(400, meta(100, undefined, `bad token ${TOKEN}`));
    const l = await sendMessengerMessage("U1", { text: "x" }, { env: ENV, fetchImpl: leaky.fetchImpl });
    assert.ok(!l.ok && !l.message.includes(TOKEN));
  });
});

describe("replyToComment", () => {
  it("Facebook replies go to /comments, Instagram replies to /replies", async () => {
    const fb = fake(200, { id: "C_REPLY" });
    assert.deepEqual(await replyToComment("facebook", "PAGE_77_c1", "ধন্যবাদ", { env: ENV, fetchImpl: fb.fetchImpl }), { ok: true, id: "C_REPLY" });
    assert.match(fb.seen[0].url, /\/v26\.0\/PAGE_77_c1\/comments$/);
    assert.deepEqual(fb.seen[0].body, { message: "ধন্যবাদ" });
    const ig = fake(200, { id: "IGR" });
    await replyToComment("instagram", "1790012", "ধন্যবাদ", { env: ENV, fetchImpl: ig.fetchImpl });
    assert.match(ig.seen[0].url, /\/1790012\/replies$/);
  });

  it("a comment id with odd characters is refused before anything is sent", async () => {
    const { fetchImpl, seen } = fake(200, { id: "x" });
    for (const id of ["../me/feed", "a b", "x?y=1", "", "a".repeat(200)]) {
      const r = await replyToComment("facebook", id, "x", { env: ENV, fetchImpl });
      assert.ok(!r.ok && r.kind === "rejected", id);
    }
    assert.equal(seen.length, 0);
  });

  it("failures: a deleted comment is a refusal, a server error may still have posted so it is uncertain", async () => {
    const gone = await replyToComment("facebook", "c_1", "x", { env: ENV, fetchImpl: fake(400, meta(100, 33)).fetchImpl });
    assert.ok(!gone.ok && gone.kind === "rejected" && !gone.retryable);
    const server = await replyToComment("facebook", "c_1", "x", { env: ENV, fetchImpl: fake(500, meta(2)).fetchImpl });
    assert.ok(!server.ok && server.kind === "uncertain" && !server.retryable);
    const limited = await replyToComment("instagram", "c_1", "x", { env: ENV, fetchImpl: fake(400, meta(4)).fetchImpl });
    assert.ok(!limited.ok && limited.kind === "rate_limit" && limited.retryable);
    const auth = await replyToComment("facebook", "c_1", "x", { env: ENV, fetchImpl: fake(400, meta(200)).fetchImpl });
    assert.ok(!auth.ok && auth.kind === "auth");
  });
});
