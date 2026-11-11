import assert from "node:assert/strict";
import { test } from "node:test";
import { safeNextPath } from "./auth-redirect";

test("safeNextPath allows a few own pages and nothing else", () => {
  assert.equal(safeNextPath("/checkout"), "/checkout");
  assert.equal(safeNextPath("/account"), "/account");
  assert.equal(safeNextPath("/cart"), "/cart");
  for (const ok of ["/admin", "/admin/orders", "/admin/orders/MSB-1001"]) assert.equal(safeNextPath(ok), ok);
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/administrator", "/admin//x", "/admin/a/b/c", "/admin/../x", "/admin?x=1", "/checkout?x=1", "javascript:alert(1)", "", null, undefined, 5]) {
    assert.equal(safeNextPath(bad), "/account", String(bad));
  }
  assert.equal(safeNextPath("//x", "/cart"), "/cart");
});
