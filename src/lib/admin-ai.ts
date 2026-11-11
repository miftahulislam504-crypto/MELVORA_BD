import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseAiConfig } from "./ai/config";
import { resetBreakers } from "./ai/store";
import { summarizeAi, type AiOverview, type RunRow, type StateRow } from "./ai/summary";
import type { Env } from "./ai/types";
import raw from "../../config/ai-providers.json";

type Db = SupabaseClient;

/** A table that does not exist yet: the migration has not been run. */
const isMissingTable = (error: { code?: string; message?: string }) => error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? "");

export type AiOverviewResult = { ok: true; data: AiOverview } | { ok: false; setupNeeded: true };

/** Providers, who is paused, and what happened in the last 24 hours. Never contains a key. */
export async function getAiOverview(db: Db, env: Env = process.env as Env, now = Date.now()): Promise<AiOverviewResult> {
  const { config, warnings } = parseAiConfig(raw);
  const since = new Date(now - 24 * 3_600_000).toISOString();
  const [states, runs] = await Promise.all([
    db.from("ai_provider_state").select("provider, failures, open_until, last_kind, last_error"),
    db.from("ai_runs").select("created_at, task, provider, model, success, latency_ms, error, kind").gte("created_at", since).order("created_at", { ascending: false }).limit(2000),
  ]);
  for (const result of [states, runs]) {
    if (result.error) {
      if (isMissingTable(result.error)) return { ok: false, setupNeeded: true };
      throw new Error(`ai overview: ${result.error.message}`);
    }
  }
  return { ok: true, data: summarizeAi({ config, env, states: (states.data ?? []) as StateRow[], runs: (runs.data ?? []) as RunRow[], now, warnings }) };
}

/** Un-pause every provider (or one). */
export async function resumeProviders(db: Db, id?: string): Promise<void> {
  await resetBreakers(db, id ? [id] : undefined);
}
