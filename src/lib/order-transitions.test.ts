import assert from "node:assert/strict";
import { test } from "node:test";
import type { OrderStatus } from "./order-status";
import { ACTION_LABEL, canTransition, isEnding, TRANSITIONS } from "./order-transitions";

const ALL: OrderStatus[] = ["pending", "confirmed", "sent_to_supplier", "shipped", "delivered", "cancelled", "returned"];

// The same table as in supabase/migrations/0005_admin.sql (admin_update_order). Change both together.
const SQL_ALLOWED = new Set(["pending>confirmed", "pending>cancelled", "confirmed>sent_to_supplier", "confirmed>cancelled", "sent_to_supplier>shipped", "sent_to_supplier>cancelled", "shipped>delivered", "shipped>returned", "delivered>returned"]);

test("the screen's rules are the database's rules, for every pair of statuses", () => {
  for (const from of ALL) for (const to of ALL) {
    if (from === to) continue;
    assert.equal(canTransition(from, to), SQL_ALLOWED.has(`${from}>${to}`), `${from} > ${to}`);
  }
});

test("finished orders cannot move; every move has a button label", () => {
  assert.deepEqual(TRANSITIONS.cancelled, []);
  assert.deepEqual(TRANSITIONS.returned, []);
  for (const to of ALL) assert.ok(ACTION_LABEL[to].length > 0);
});

test("cancel and return ask for confirmation", () => {
  assert.ok(isEnding("cancelled") && isEnding("returned"));
  assert.ok(!isEnding("shipped") && !isEnding("confirmed"));
});
