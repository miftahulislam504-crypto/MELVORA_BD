import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resetBreakers, supabaseBreakerStore, supabaseRunLogger } from "./store";

/** A tiny stand-in for the Supabase client: it records what was asked and answers from a table of rows. */
function fakeDb(rows: Record<string, unknown>[] = [], error: { message: string } | null = null) {
  const calls: { op: string; table: string; arg?: unknown; filter?: unknown }[] = [];
  const db = {
    from(table: string) {
      return {
        select: () => ({ in: async (column: string, values: string[]) => (calls.push({ op: "select", table, filter: [column, values] }), { data: rows, error }) }),
        upsert: async (arg: unknown, options: unknown) => (calls.push({ op: "upsert", table, arg: { arg, options } }), { error }),
        insert: async (arg: unknown) => (calls.push({ op: "insert", table, arg }), { error }),
        delete: () => ({
          in: async (column: string, values: string[]) => (calls.push({ op: "delete", table, filter: [column, values] }), { error }),
          neq: async (column: string, value: string) => (calls.push({ op: "delete-all", table, filter: [column, value] }), { error }),
        }),
      };
    },
  };
  return { db: db as unknown as SupabaseClient, calls };
}

test("breaker rows are read into states, with the pause as a timestamp", async () => {
  const { db, calls } = fakeDb([
    { provider: "gemini", failures: 2, open_until: "2026-11-09T12:10:00Z", last_kind: "rate_limit", last_error: "HTTP 429", updated_at: "2026-11-09T12:00:00Z" },
    { provider: "groq", failures: 0, open_until: null, last_kind: null, last_error: null, updated_at: "2026-11-09T12:00:00Z" },
  ]);
  const states = await supabaseBreakerStore(db).load(["gemini", "groq", "cf"]);
  assert.deepEqual(calls[0].filter, ["provider", ["gemini", "groq", "cf"]]);
  assert.equal(states.gemini.openUntil, Date.parse("2026-11-09T12:10:00Z"));
  assert.equal(states.gemini.lastKind, "rate_limit");
  assert.equal(states.groq.openUntil, 0);
  assert.equal(states.groq.lastKind, undefined);
  assert.equal(states.cf, undefined);
  assert.deepEqual(await supabaseBreakerStore(fakeDb().db).load([]), {}, "nothing to ask for, no query");
});

test("saving writes one row per provider (upsert on the provider id); a closed breaker has no pause time", async () => {
  const { db, calls } = fakeDb();
  const store = supabaseBreakerStore(db);
  await store.save("gemini", { failures: 3, openUntil: Date.parse("2026-11-09T12:10:00Z"), lastKind: "server", lastError: "HTTP 500", updatedAt: Date.parse("2026-11-09T12:00:00Z") });
  await store.save("groq", { failures: 0, openUntil: 0, updatedAt: Date.parse("2026-11-09T12:00:00Z") });
  const [a, b] = calls.map((c) => (c.arg as { arg: Record<string, unknown>; options: unknown }));
  assert.deepEqual(a.options, { onConflict: "provider" });
  assert.deepEqual(a.arg, { provider: "gemini", failures: 3, open_until: "2026-11-09T12:10:00.000Z", last_kind: "server", last_error: "HTTP 500", updated_at: "2026-11-09T12:00:00.000Z" });
  assert.deepEqual([b.arg.open_until, b.arg.last_kind, b.arg.last_error], [null, null, null]);
});

test("a database error is raised so the router can fall back to its in-memory copy", async () => {
  const failing = fakeDb([], { message: "relation does not exist" }).db;
  await assert.rejects(supabaseBreakerStore(failing).load(["gemini"]), /ai_provider_state/);
  await assert.rejects(supabaseBreakerStore(failing).save("gemini", { failures: 1, openUntil: 0, updatedAt: 1 }), /ai_provider_state/);
  await assert.rejects(supabaseRunLogger(failing)({ task: "t", provider: "p", model: null, success: true, latencyMs: 1, error: null, kind: null, attempt: 0 }), /ai_runs/);
});

test("a run is logged in the ai_runs columns, with whole milliseconds and a shortened error", async () => {
  const { db, calls } = fakeDb();
  await supabaseRunLogger(db)({ task: "caption", provider: "gemini", model: "g1", success: false, latencyMs: 1234.7, error: "e".repeat(500), kind: "timeout", attempt: 1 });
  const row = calls[0].arg as Record<string, unknown>;
  assert.equal(calls[0].table, "ai_runs");
  assert.deepEqual([row.task, row.provider, row.model, row.success, row.latency_ms, row.kind, row.attempt], ["caption", "gemini", "g1", false, 1235, "timeout", 1]);
  assert.equal(String(row.error).length, 300);
});

test("resuming deletes the named providers' rows, or every row", async () => {
  const { db, calls } = fakeDb();
  await resetBreakers(db, ["gemini"]);
  await resetBreakers(db);
  assert.deepEqual(calls.map((c) => [c.op, c.filter]), [["delete", ["provider", ["gemini"]]], ["delete-all", ["provider", ""]]]);
});
