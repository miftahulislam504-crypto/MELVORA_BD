import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN_GENERIC, parseAdminError } from "./admin-errors";

test("database errors become admin messages with a status", () => {
  assert.equal(parseAdminError("ADMIN_ERROR:not_found").status, 404);
  const move = parseAdminError("ADMIN_ERROR:bad_transition:pending>shipped");
  assert.equal(move.status, 409);
  assert.match(move.message, /New.*Shipped/);
  assert.match(parseAdminError("ADMIN_ERROR:too_long:tracking_code").message, /Tracking code is too long/);
  assert.equal(parseAdminError("ADMIN_ERROR:invalid_cost").status, 400);
});

test("anything else is a generic error that leaks nothing", () => {
  for (const input of ["duplicate key value violates unique constraint", "ADMIN_ERROR:something_new", "", null, undefined]) assert.deepEqual(parseAdminError(input), ADMIN_GENERIC);
});
