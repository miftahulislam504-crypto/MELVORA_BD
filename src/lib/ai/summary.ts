import type { AiConfig, Env } from "./types";

/** What the admin AI screen shows. Built from the config, the breaker rows and the last day of ai_runs. Pure: easy to test. */

export interface StateRow {
  provider: string;
  failures: number | null;
  open_until: string | null;
  last_kind: string | null;
  last_error: string | null;
}

export interface RunRow {
  created_at: string;
  task: string;
  provider: string;
  model: string | null;
  success: boolean;
  latency_ms: number | null;
  error: string | null;
  kind: string | null;
}

export type ProviderStatus = "ready" | "paused" | "off" | "no_key";

export interface ProviderSummary {
  id: string;
  type: string;
  model: string;
  status: ProviderStatus;
  /** Names (never values) of the environment variables still missing. */
  missingEnv: string[];
  pausedUntil: string | null;
  failures: number;
  lastKind: string | null;
  lastError: string | null;
  calls: number;
  ok: number;
  failed: number;
  avgMs: number | null;
}

export interface AiOverview {
  providers: ProviderSummary[];
  template: { used: number; failed: number };
  recent: RunRow[];
  warnings: string[];
  budgetMs: number;
}

export const RECENT_LIMIT = 30;

export function summarizeAi(input: { config: AiConfig; env: Env; states: StateRow[]; runs: RunRow[]; now: number; warnings?: string[] }): AiOverview {
  const { config, env, states, runs, now } = input;
  const stateOf = new Map(states.map((s) => [s.provider, s]));
  const providers = config.providers.map((p): ProviderSummary => {
    const state = stateOf.get(p.id);
    const missingEnv = p.keyEnv.filter((name) => !env[name]);
    const pausedUntilMs = state?.open_until ? Date.parse(state.open_until) : 0;
    const mine = runs.filter((r) => r.provider === p.id);
    const timed = mine.filter((r) => r.latency_ms !== null && r.success);
    const status: ProviderStatus = !p.enabled ? "off" : missingEnv.length > 0 ? "no_key" : pausedUntilMs > now ? "paused" : "ready";
    return {
      id: p.id,
      type: p.type,
      model: p.model,
      status,
      missingEnv,
      pausedUntil: status === "paused" ? new Date(pausedUntilMs).toISOString() : null,
      failures: state?.failures ?? 0,
      lastKind: state?.last_kind ?? null,
      lastError: state?.last_error ?? null,
      calls: mine.length,
      ok: mine.filter((r) => r.success).length,
      failed: mine.filter((r) => !r.success).length,
      avgMs: timed.length > 0 ? Math.round(timed.reduce((sum, r) => sum + (r.latency_ms ?? 0), 0) / timed.length) : null,
    };
  });
  const template = runs.filter((r) => r.provider === "template");
  return {
    providers,
    template: { used: template.filter((r) => r.success).length, failed: template.filter((r) => !r.success).length },
    recent: runs.slice(0, RECENT_LIMIT),
    warnings: input.warnings ?? [],
    budgetMs: config.budgetMs,
  };
}
