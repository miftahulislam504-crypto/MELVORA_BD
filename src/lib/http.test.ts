import assert from "node:assert/strict";
import { test } from "node:test";
import { bearerToken, json, readJsonBody, tooManyRequests } from "./http";

const post = (body: string, headers: Record<string, string> = {}) => new Request("http://x/api", { method: "POST", body, headers });

test("readJsonBody parses valid JSON and rejects bad or oversized bodies", async () => {
  assert.deepEqual(await readJsonBody(post('{"a":1}')), { ok: true, value: { a: 1 } });
  assert.deepEqual(await readJsonBody(post("not json")), { ok: false, status: 400 });
  assert.deepEqual(await readJsonBody(post("x".repeat(100)), 50), { ok: false, status: 413 });
  assert.deepEqual(await readJsonBody(post("{}", { "content-length": "999999" })), { ok: false, status: 413 });
});

test("json responses are never cached", async () => {
  const res = json({ ok: true }, 201);
  assert.equal(res.status, 201);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), { ok: true });
});

test("bearerToken reads a bearer header and nothing else", () => {
  const req = (h?: string) => new Request("http://x", { headers: h ? { authorization: h } : {} });
  assert.equal(bearerToken(req("Bearer abc.def-ghi")), "abc.def-ghi");
  assert.equal(bearerToken(req("bearer abc")), "abc");
  assert.equal(bearerToken(req("Basic abc")), null);
  assert.equal(bearerToken(req("Bearer a b")), null);
  assert.equal(bearerToken(req()), null);
});

const streamOf = (chunks: Uint8Array[]) =>
  new Request("http://x/api", {
    method: "POST",
    body: new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }),
    duplex: "half",
  } as RequestInit);

test("readJsonBody counts bytes, not characters, and stops reading a body that is too long", async () => {
  // 30 Bengali letters are 90 bytes in UTF-8
  const bengali = JSON.stringify({ a: "ক".repeat(30) });
  assert.deepEqual(await readJsonBody(post(bengali), 100), { ok: true, value: { a: "ক".repeat(30) } });
  assert.deepEqual(await readJsonBody(post(bengali), 60), { ok: false, status: 413 });

  // A body sent in pieces without a Content-Length: refused once the total passes the limit
  const piece = new TextEncoder().encode("x".repeat(40));
  assert.deepEqual(await readJsonBody(streamOf([piece, piece, piece]), 100), { ok: false, status: 413 });
  const small = new TextEncoder().encode('{"a":');
  assert.deepEqual(await readJsonBody(streamOf([small, new TextEncoder().encode("1}")]), 100), { ok: true, value: { a: 1 } });
});

test("readJsonBody refuses a body that is not valid UTF-8 or is empty", async () => {
  const bad = new Request("http://x/api", { method: "POST", body: new Uint8Array([0x7b, 0x22, 0xff, 0xfe, 0x22, 0x7d]) });
  assert.deepEqual(await readJsonBody(bad), { ok: false, status: 400 });
  assert.deepEqual(await readJsonBody(post("")), { ok: false, status: 400 });
});

test("tooManyRequests answers 429 with Retry-After and the error shape the screens read", async () => {
  const res = tooManyRequests(12.2, "Slow down.");
  assert.equal(res.status, 429);
  assert.equal(res.headers.get("retry-after"), "13");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), { ok: false, error: { code: "rate_limited", message: "Slow down." } });
  assert.equal(tooManyRequests(0, "x").headers.get("retry-after"), "1");
});
