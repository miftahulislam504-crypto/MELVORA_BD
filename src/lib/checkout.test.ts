import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanText, validateCheckout, validateProfile } from "./checkout";

const good = { name: "  Rahim   Uddin ", phone: "+880 1712-345678", email: "", district: "dhaka", area: "Mirpur", address: "House 4, Road 2, Section 10", notes: "" };

test("validateCheckout cleans and normalizes good input", () => {
  const r = validateCheckout(good);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.name, "Rahim Uddin");
    assert.equal(r.value.phone, "01712345678");
    assert.equal(r.value.email, null);
    assert.equal(r.value.district, "Dhaka");
    assert.equal(r.value.division, "Dhaka");
    assert.equal(r.value.notes, null);
  }
});

test("validateCheckout reports every problem at once, by field", () => {
  const r = validateCheckout({ name: "R", phone: "123", email: "nope", district: "Mirpur", area: "", address: "x", notes: "" });
  assert.ok(!r.ok);
  if (!r.ok) assert.deepEqual(Object.keys(r.errors).sort(), ["address", "area", "district", "email", "name", "phone"]);
});

test("validateCheckout accepts an email and lowercases it; keeps notes", () => {
  const r = validateCheckout({ ...good, email: "Rahim@Example.COM", notes: "Call before\ncoming" });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.email, "rahim@example.com");
    assert.equal(r.value.notes, "Call before coming");
  }
});

test("validateCheckout handles input that is not an object", () => {
  for (const input of [null, undefined, "x", 5, [], [1]]) assert.ok(!validateCheckout(input).ok);
});

test("cleanText strips control characters and limits length", () => {
  assert.equal(cleanText("a\u0000b\tc\n\nd", 50), "a b c d");
  assert.equal(cleanText("x".repeat(500), 10).length, 10);
  assert.equal(cleanText(42, 10), "");
});

test("validateProfile needs a name and phone; the address is all or nothing", () => {
  const noAddress = validateProfile({ name: "Rahim", phone: "01712345678" });
  assert.ok(noAddress.ok);
  if (noAddress.ok) assert.equal(noAddress.value.address, null);

  const partial = validateProfile({ name: "Rahim", phone: "01712345678", district: "Dhaka" });
  assert.ok(!partial.ok);
  if (!partial.ok) assert.deepEqual(Object.keys(partial.errors).sort(), ["address", "area"]);

  const full = validateProfile({ name: "Rahim", phone: "01712345678", district: "Sylhet", area: "Zindabazar", address: "Flat 3, Road 1" });
  assert.ok(full.ok);
  if (full.ok) assert.equal(full.value.address?.division, "Sylhet");

  assert.ok(!validateProfile({ name: "", phone: "bad" }).ok);
});
