import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBlockId, parseBlockInput, toBlockedContact } from "./blocklist";
import { parseRiskFlags, RISK_LABEL, RISK_SHORT } from "./risk";

test("a phone is stored in the 11-digit form whichever way it was typed", () => {
  for (const typed of ["01712345678", "+880 1712-345678", "8801712345678", "১৭১২৩৪৫৬৭৮".replace(/^/, "০")]) {
    const r = parseBlockInput({ kind: "phone", value: typed });
    assert.ok(r.ok, typed);
    if (r.ok) assert.deepEqual([r.value, r.matchValue], ["01712345678", "01712345678"]);
  }
});

test("a bad phone is refused with a message", () => {
  for (const typed of ["", "123", "0171234", "02-9876543", "abc"]) {
    const r = parseBlockInput({ kind: "phone", value: typed });
    assert.equal(r.ok, false, typed);
    if (!r.ok) assert.match(r.message, /valid Bangladesh mobile number/);
  }
});

test("name and address text is trimmed, squeezed and compared in lower case", () => {
  const r = parseBlockInput({ kind: "name", value: "  Prank   KUMAR ", reason: "  fake   orders " });
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual([r.value, r.matchValue, r.reason], ["Prank KUMAR", "prank kumar", "fake orders"]);
  const a = parseBlockInput({ kind: "address", value: "Fake Road 99" });
  assert.ok(a.ok);
  if (a.ok) assert.equal(a.reason, null);
});

test("text that is too short or too long is refused, because a short piece blocks real customers", () => {
  assert.equal(parseBlockInput({ kind: "name", value: "Al" }).ok, false);
  assert.equal(parseBlockInput({ kind: "address", value: "   abc   " }).ok, false);
  assert.equal(parseBlockInput({ kind: "name", value: "x".repeat(121) }).ok, false);
  assert.equal(parseBlockInput({ kind: "name", value: "abcd" }).ok, true);
  assert.equal(parseBlockInput({ kind: "name", value: "abcd", reason: "r".repeat(201) }).ok, false);
});

test("unknown kinds and strange bodies are refused", () => {
  for (const body of [null, undefined, [], "x", {}, { kind: "email", value: "a@b.com" }, { kind: "phone" }, { kind: "phone", value: 1712345678 }]) {
    assert.equal(parseBlockInput(body).ok, false, JSON.stringify(body));
  }
});

test("a database row becomes a list entry, and a broken row is dropped", () => {
  assert.deepEqual(toBlockedContact({ id: 3, kind: "phone", value: "01711111111", reason: null, active: true, hits: 2, last_hit_at: "2026-11-10T10:00:00Z", created_at: "2026-11-01T00:00:00Z" }), {
    id: 3, kind: "phone", value: "01711111111", reason: null, active: true, hits: 2, lastHitAt: "2026-11-10T10:00:00Z", createdAt: "2026-11-01T00:00:00Z",
  });
  assert.equal(toBlockedContact({ id: 3, kind: "other", value: "x" }), null);
  assert.equal(toBlockedContact({ kind: "phone", value: "x" }), null);
  assert.equal(toBlockedContact(null), null);
  assert.equal(toBlockedContact({ id: 1, kind: "name", value: "abcd", active: "yes" })?.active, false);
});

test("the id in the address must be a plain number", () => {
  assert.equal(parseBlockId("42"), 42);
  for (const bad of ["", "0x1", "1.5", "-1", "1e3", "abc", "1234567890123", " 4"]) assert.equal(parseBlockId(bad), null, bad);
});

test("risk flags: only known flags are kept, and every flag has both texts", () => {
  assert.deepEqual(parseRiskFlags(["past_cancelled", "nonsense", 5, "many_today"]), ["past_cancelled", "many_today"]);
  assert.deepEqual(parseRiskFlags(null), []);
  assert.deepEqual(parseRiskFlags("past_cancelled"), []);
  assert.deepEqual(Object.keys(RISK_LABEL).sort(), Object.keys(RISK_SHORT).sort());
});
