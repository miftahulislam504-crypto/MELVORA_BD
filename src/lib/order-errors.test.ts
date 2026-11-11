import assert from "node:assert/strict";
import { test } from "node:test";
import { GENERIC_FAILURE, parseOrderError } from "./order-errors";

test("errors raised by create_order become customer messages with the right status", () => {
  const out = parseOrderError("ORDER_ERROR:out_of_stock:Sold Out Cap");
  assert.equal(out.code, "out_of_stock");
  assert.equal(out.status, 409);
  assert.match(out.message, /Sold Out Cap/);

  assert.equal(parseOrderError("ORDER_ERROR:rate_limited").status, 429);
  assert.equal(parseOrderError("ORDER_ERROR:product_unavailable").status, 409);
  assert.equal(parseOrderError("ORDER_ERROR:invalid_items").status, 400);
});

test("price_changed carries the new total", () => {
  const out = parseOrderError("ORDER_ERROR:price_changed:609.00");
  assert.equal(out.code, "price_changed");
  assert.equal(out.newTotal, 609);
});

test("anything unknown becomes a generic error that leaks nothing", () => {
  for (const input of ["duplicate key value violates unique constraint", "ORDER_ERROR:something_new", "", null, undefined]) {
    assert.deepEqual(parseOrderError(input), GENERIC_FAILURE);
  }
});
