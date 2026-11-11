import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_OPS, parseOpsSettings, toStoredOps, validateOpsSettings } from "./ops-settings";

test("parseOpsSettings reads the stored row and falls back field by field", () => {
  assert.deepEqual(parseOpsSettings(toStoredOps(DEFAULT_OPS)), DEFAULT_OPS);
  assert.deepEqual(parseOpsSettings(null), DEFAULT_OPS);
  assert.equal(parseOpsSettings({ auto_hide_days: null }).autoHideDays, null);
  assert.equal(parseOpsSettings({ auto_hide_days: 0 }).autoHideDays, 0);
  assert.equal(parseOpsSettings({ auto_hide_days: -1, pending_hours: "x", shipped_hours: 100 }).autoHideDays, DEFAULT_OPS.autoHideDays);
  assert.equal(parseOpsSettings({ shipped_hours: 100 }).shippedHours, 100);
});

test("validateOpsSettings accepts good numbers, including never and at once", () => {
  assert.deepEqual(validateOpsSettings({ autoHideDays: null, pendingHours: 6, confirmedHours: 12, supplierHours: 48, shippedHours: 120 }), { ok: true, value: { autoHideDays: null, pendingHours: 6, confirmedHours: 12, supplierHours: 48, shippedHours: 120 } });
  const now = validateOpsSettings({ ...DEFAULT_OPS, autoHideDays: 0 });
  assert.ok(now.ok && now.value.autoHideDays === 0);
});

test("validateOpsSettings reports every bad field", () => {
  const r = validateOpsSettings({ autoHideDays: 1.5, pendingHours: 0, confirmedHours: 721, supplierHours: "24", shippedHours: undefined });
  assert.ok(!r.ok);
  if (!r.ok) assert.deepEqual(Object.keys(r.errors).sort(), ["autoHideDays", "confirmedHours", "pendingHours", "shippedHours", "supplierHours"]);
  assert.ok(!validateOpsSettings(null).ok);
});
