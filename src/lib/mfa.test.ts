import assert from "node:assert/strict";
import { test } from "node:test";
import { aalFromToken, mfaRequired, mfaState } from "./mfa";

const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = (claims: unknown) => `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(claims)}.signature`;

test("aalFromToken reads the assurance level of a sign-in token", () => {
  assert.equal(aalFromToken(token({ sub: "u1", aal: "aal2", amr: [{ method: "totp" }] })), "aal2");
  assert.equal(aalFromToken(token({ sub: "u1", aal: "aal1" })), "aal1");
});

test("aalFromToken is null for anything it cannot trust, so it is never mistaken for aal2", () => {
  for (const bad of [null, undefined, "", "abc", "a.b", "a.%%%.c", token({ sub: "u1" }), token({ aal: "AAL2" }), token({ aal: 2 }), token("aal2"), token(null)]) {
    assert.equal(aalFromToken(bad as string | null | undefined), null, String(bad));
  }
});

test("aalFromToken handles non-ASCII claims and base64url padding", () => {
  assert.equal(aalFromToken(token({ aal: "aal2", user_metadata: { full_name: "মিফতাহুল" } })), "aal2");
  assert.equal(aalFromToken(token({ aal: "aal1", pad: "x".repeat(7) })), "aal1");
});

test("the code is required unless ADMIN_MFA_REQUIRED is switched off", () => {
  assert.equal(mfaRequired(undefined), true);
  assert.equal(mfaRequired(""), true);
  assert.equal(mfaRequired("true"), true);
  assert.equal(mfaRequired("yes"), true);
  assert.equal(mfaRequired("garbage"), true, "an unknown value must not switch the protection off");
  for (const off of ["false", "FALSE", " 0 ", "off", "No"]) assert.equal(mfaRequired(off), false, off);
});

test("mfaState: what the admin screen must do next", () => {
  assert.equal(mfaState({ required: true, aal: "aal2", hasVerifiedFactor: true }), "ok");
  assert.equal(mfaState({ required: true, aal: "aal1", hasVerifiedFactor: true }), "verify");
  assert.equal(mfaState({ required: true, aal: "aal1", hasVerifiedFactor: false }), "enroll");
  assert.equal(mfaState({ required: true, aal: null, hasVerifiedFactor: true }), "verify");
  assert.equal(mfaState({ required: false, aal: "aal1", hasVerifiedFactor: false }), "ok");
});
