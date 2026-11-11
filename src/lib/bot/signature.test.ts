import assert from "node:assert/strict";
import { test } from "node:test";
import { safeEqual, signBody, verifyMetaSignature, webhookChallenge } from "./signature";

const SECRET = "app-secret-for-tests";
const BODY = JSON.stringify({ object: "page", entry: [{ id: "1", messaging: [] }] });

test("a body signed with the app secret passes, in either letter case", async () => {
  const sig = await signBody(BODY, SECRET);
  assert.equal(await verifyMetaSignature(BODY, `sha256=${sig}`, SECRET), true);
  assert.equal(await verifyMetaSignature(BODY, `sha256=${sig.toUpperCase()}`, SECRET), true);
  assert.equal(await verifyMetaSignature(new TextEncoder().encode(BODY), `sha256=${sig}`, SECRET), true);
});

test("the signature matches a known HMAC-SHA256 value", async () => {
  // RFC 4231 test case 2: key "Jefe", data "what do ya want for nothing?"
  assert.equal(await signBody("what do ya want for nothing?", "Jefe"), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
});

test("a changed body, a wrong secret, a missing header or a malformed header fail", async () => {
  const sig = await signBody(BODY, SECRET);
  assert.equal(await verifyMetaSignature(`${BODY} `, `sha256=${sig}`, SECRET), false);
  assert.equal(await verifyMetaSignature(BODY, `sha256=${sig}`, "another-secret"), false);
  assert.equal(await verifyMetaSignature(BODY, null, SECRET), false);
  assert.equal(await verifyMetaSignature(BODY, "", SECRET), false);
  assert.equal(await verifyMetaSignature(BODY, sig, SECRET), false, "needs the sha256= prefix");
  assert.equal(await verifyMetaSignature(BODY, "sha1=" + sig.slice(0, 40), SECRET), false);
  assert.equal(await verifyMetaSignature(BODY, `sha256=${sig.slice(0, 62)}`, SECRET), false, "too short");
  assert.equal(await verifyMetaSignature(BODY, `sha256=${sig}`, undefined), false, "no secret configured: nothing is trusted");
  assert.equal(await verifyMetaSignature(BODY, `sha256=${sig}`, ""), false);
});

test("safeEqual compares whole strings", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual("", ""), true);
});

test("the subscription check echoes the challenge only for the right token", () => {
  const ok = new URLSearchParams({ "hub.mode": "subscribe", "hub.verify_token": "tok", "hub.challenge": "12345" });
  assert.equal(webhookChallenge(ok, "tok"), "12345");
  assert.equal(webhookChallenge(ok, "other"), null);
  assert.equal(webhookChallenge(ok, undefined), null, "no token configured: refuse");
  assert.equal(webhookChallenge(new URLSearchParams({ "hub.mode": "unsubscribe", "hub.verify_token": "tok", "hub.challenge": "1" }), "tok"), null);
  assert.equal(webhookChallenge(new URLSearchParams({ "hub.mode": "subscribe", "hub.verify_token": "tok" }), "tok"), null);
  assert.equal(webhookChallenge(new URLSearchParams({ "hub.mode": "subscribe", "hub.challenge": "1" }), "tok"), null);
});
