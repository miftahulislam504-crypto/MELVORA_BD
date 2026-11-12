import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_WISHLIST, normalizeIds, parseWishlist, serializeWishlist, toggleId } from "./wishlist";
import { sniffImage } from "./image-sniff";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

test("parseWishlist survives broken storage", () => {
  assert.deepEqual(parseWishlist(null), []);
  assert.deepEqual(parseWishlist("{not json"), []);
  assert.deepEqual(parseWishlist('{"a":1}'), []);
  assert.deepEqual(parseWishlist(JSON.stringify([A, "nope", A, 5, B.toUpperCase()])), [A, B]);
});

test("toggleId adds at the front and removes", () => {
  assert.deepEqual(toggleId([A], B), [B, A]);
  assert.deepEqual(toggleId([B, A], B), [A]);
  assert.deepEqual(toggleId([A], "bad"), [A]);
});

test("the list is capped", () => {
  const many = Array.from({ length: MAX_WISHLIST + 10 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
  assert.equal(normalizeIds(many).length, MAX_WISHLIST);
  assert.deepEqual(parseWishlist(serializeWishlist([A, B])), [A, B]);
});

test("sniffImage reads the type from the first bytes", () => {
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.ext, "jpg");
  assert.equal(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.ext, "png");
  assert.equal(sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))?.ext, "webp");
  assert.equal(sniffImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>")), null);
  assert.equal(sniffImage(new Uint8Array([])), null);
});
