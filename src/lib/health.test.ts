import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHealth, maySeeHealthDetail } from "./health";

const time = new Date("2026-11-10T10:00:00Z");
const detail = { app: "MIx Shop BD", phase: 8, integrations: { supabase: true, telegram: false }, lastSync: null };

test("the public answer is only ok, database and time", () => {
  const up = buildHealth({ databaseUp: true, time, detail: null });
  assert.equal(up.status, 200);
  assert.deepEqual(up.body, { ok: true, database: true, time: "2026-11-10T10:00:00.000Z" });
  assert.ok(!JSON.stringify(up.body).includes("integrations"));
});

test("a monitor sees 503 when the database cannot be reached", () => {
  const down = buildHealth({ databaseUp: false, time, detail: null });
  assert.equal(down.status, 503);
  assert.equal(down.body.ok, false);
  assert.equal(down.body.database, false);
});

test("the details are added only when they were allowed", () => {
  const full = buildHealth({ databaseUp: true, time, detail });
  assert.deepEqual(full.body.integrations, { supabase: true, telegram: false });
  assert.equal(full.body.phase, 8);
  assert.equal(buildHealth({ databaseUp: false, time, detail }).status, 503);
});

test("details need the exact HEALTH_TOKEN, and a token of 16+ characters", () => {
  const token = "a-long-secret-token-123";
  assert.equal(maySeeHealthDetail(`Bearer ${token}`, token), true);
  assert.equal(maySeeHealthDetail(`bearer ${token}`, token), true);
  assert.equal(maySeeHealthDetail(`Bearer ${token}x`, token), false);
  assert.equal(maySeeHealthDetail(`Bearer wrong`, token), false);
  assert.equal(maySeeHealthDetail(token, token), false);
  assert.equal(maySeeHealthDetail(null, token), false);
  assert.equal(maySeeHealthDetail("Bearer ", token), false);
  assert.equal(maySeeHealthDetail(`Bearer ${token}`, undefined), false);
  assert.equal(maySeeHealthDetail("Bearer short", "short"), false, "a short token is refused even when it matches");
  assert.equal(maySeeHealthDetail("Bearer ", ""), false);
});
