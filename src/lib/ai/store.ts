import type { SupabaseClient } from "@supabase/supabase-js";
import type { BreakerState, BreakerStore } from "./breaker";
import type { RouterDeps, RunLog } from "./router";

/** Breaker memory in the ai_provider_state table, so a paused provider stays paused between runs and between server instances. */
export function supabaseBreakerStore(db: SupabaseClient): BreakerStore {
  return {
    async load(ids) {
      if (ids.length === 0) return {};
      const { data, error } = await db.from("ai_provider_state").select("provider, failures, open_until, last_kind, last_error, updated_at").in("provider", ids);
      if (error) throw new Error(`ai_provider_state: ${error.message}`);
      const out: Record<string, BreakerState> = {};
      for (const row of data ?? []) {
        out[String(row.provider)] = {
          failures: Number(row.failures) || 0,
          openUntil: row.open_until ? Date.parse(String(row.open_until)) || 0 : 0,
          lastKind: row.last_kind ? String(row.last_kind) : undefined,
          lastError: row.last_error ? String(row.last_error) : undefined,
          updatedAt: Date.parse(String(row.updated_at)) || 0,
        };
      }
      return out;
    },
    async save(id, state) {
      const { error } = await db.from("ai_provider_state").upsert(
        {
          provider: id,
          failures: state.failures,
          open_until: state.openUntil > 0 ? new Date(state.openUntil).toISOString() : null,
          last_kind: state.lastKind ?? null,
          last_error: state.lastError ?? null,
          updated_at: new Date(state.updatedAt || Date.now()).toISOString(),
        },
        { onConflict: "provider" },
      );
      if (error) throw new Error(`ai_provider_state: ${error.message}`);
    },
  };
}

/** One row in ai_runs for every provider call (and for a template answer). */
export function supabaseRunLogger(db: SupabaseClient): (entry: RunLog) => Promise<void> {
  return async (entry) => {
    const { error } = await db.from("ai_runs").insert({
      task: entry.task,
      provider: entry.provider,
      model: entry.model,
      success: entry.success,
      latency_ms: Math.max(0, Math.round(entry.latencyMs)),
      error: entry.error ? entry.error.slice(0, 300) : null,
      kind: entry.kind,
      attempt: entry.attempt,
    });
    if (error) throw new Error(`ai_runs: ${error.message}`);
  };
}

/**
 * What a job passes to runAi to remember paused providers and write the log in the database:
 * `runAi(task, input, supabaseDeps(db))`. Without it the router still works, it just forgets everything when the process ends.
 */
export function supabaseDeps(db: SupabaseClient): Pick<RouterDeps, "store" | "log"> {
  return { store: supabaseBreakerStore(db), log: supabaseRunLogger(db) };
}

/** Un-pause providers (all, or the ones named). Used by the admin screen after a key or model has been fixed. */
export async function resetBreakers(db: SupabaseClient, ids?: string[]): Promise<void> {
  const query = db.from("ai_provider_state").delete();
  const { error } = ids && ids.length > 0 ? await query.in("provider", ids) : await query.neq("provider", "");
  if (error) throw new Error(`ai_provider_state: ${error.message}`);
}
