import { MemoryBreakerStore, isOpen, recordFailure, recordSuccess, type BreakerState, type BreakerStore } from "./breaker";
import { configuredProviders, defaultAiConfig } from "./config";
import { callProvider } from "./providers";
import { AiProviderError, type AiConfig, type Env, type ErrorKind, type FetchLike, type ImagePart, type ProviderConfig } from "./types";
import { validateOutput, type OutputSpec } from "./validate";

/** A job for the router: how to ask, how to check the answer, and what to use when no AI answer is good enough. */
export interface AiTask<I> {
  name: string;
  system(input: I): string;
  user(input: I): string;
  spec(input: I): OutputSpec;
  /** Pictures to attach (Phase 10). Only providers with `vision: true` in config/ai-providers.json receive them. */
  images?(input: I): ImagePart[];
  /** The answer used when every provider fails or returns something that does not pass the checks. Must pass the same checks. */
  template(input: I): string;
  maxTokens?: number;
  temperature?: number;
}

export interface Attempt {
  provider: string;
  model: string;
  ok: boolean;
  kind?: ErrorKind | "circuit_open";
  detail?: string;
  ms: number;
}

export interface AiResult<V = string> {
  /** false only when even the template failed the checks: the caller must not use `text`. */
  ok: boolean;
  /** Where the answer came from: an AI provider, the template, or nowhere. */
  source: "provider" | "template" | "none";
  provider: string | null;
  model: string | null;
  text: string;
  /** The parsed JSON for JSON tasks, otherwise the same as `text`. */
  value: V | null;
  attempts: Attempt[];
  error?: string;
  latencyMs: number;
}

/** One row for the ai_runs table. */
export interface RunLog {
  task: string;
  provider: string;
  model: string | null;
  success: boolean;
  latencyMs: number;
  error: string | null;
  kind: string | null;
  attempt: number;
}

export interface RouterDeps {
  config?: AiConfig;
  env?: Env;
  fetchImpl?: FetchLike;
  store?: BreakerStore;
  log?: (entry: RunLog) => Promise<void> | void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const RETRYABLE: ErrorKind[] = ["timeout", "network", "server"];
const MIN_ATTEMPT_MS = 1500;
const BACKOFF_MS = 500;

/** Keep secrets out of logs and the admin screen. */
function redact(text: string, env: Env, providers: ProviderConfig[]): string {
  let out = text;
  for (const p of providers) {
    for (const name of p.keyEnv) {
      const secret = env[name];
      if (secret && secret.length >= 6) out = out.split(secret).join("***");
    }
  }
  return out;
}

function trailFor(task: string, a: Attempt, attempt: number): RunLog {
  return { task, provider: a.provider, model: a.model, success: a.ok, latencyMs: a.ms, error: a.ok ? null : (a.detail ?? a.kind ?? "failed"), kind: a.kind ?? null, attempt };
}

/**
 * Ask the providers in order (config/ai-providers.json) until one gives an answer that passes the checks.
 * Paused providers are skipped, a rate limit moves straight on, timeouts and server errors are retried a little.
 * If nothing works the template answer is used. This function never throws.
 */
export async function runAi<I, V = string>(task: AiTask<I>, input: I, deps: RouterDeps = {}): Promise<AiResult<V>> {
  const config = deps.config ?? defaultAiConfig();
  const env = deps.env ?? (process.env as Env);
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((url, init) => fetch(url, init));
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const store = deps.store ?? new MemoryBreakerStore();
  const started = now();
  const attempts: Attempt[] = [];

  const record = async (entry: RunLog) => {
    try {
      await deps.log?.(entry);
    } catch {
      /* logging must never break a job */
    }
  };

  const providers = configuredProviders(config, env);
  let spec: OutputSpec;
  let system: string;
  let user: string;
  let images: ImagePart[] = [];
  try {
    spec = task.spec(input);
    system = task.system(input);
    user = task.user(input);
    images = task.images?.(input) ?? [];
  } catch (error) {
    return { ok: false, source: "none", provider: null, model: null, text: "", value: null, attempts, error: `task input problem: ${error instanceof Error ? error.message : "unknown"}`, latencyMs: now() - started };
  }

  let states: Record<string, BreakerState> = {};
  try {
    states = await store.load(providers.map((p) => p.id));
  } catch {
    /* no saved state: treat every provider as available */
  }
  const persist = async (id: string, state: BreakerState) => {
    states[id] = state;
    try {
      await store.save(id, state);
    } catch {
      /* the in-memory copy still protects this run */
    }
  };

  for (const p of providers) {
    if (isOpen(states[p.id], now())) {
      attempts.push({ provider: p.id, model: p.model, ok: false, kind: "circuit_open", detail: "paused after earlier failures", ms: 0 });
      continue;
    }
    for (let attempt = 0; attempt <= p.retries; attempt++) {
      const remaining = config.budgetMs - (now() - started);
      if (remaining < MIN_ATTEMPT_MS) break;
      const t0 = now();
      let kind: ErrorKind | null = null;
      let detail = "";
      let retryAfter: number | undefined;
      try {
        const text = await callProvider(
          p,
          { system, user, json: Boolean(spec.json), maxTokens: task.maxTokens ?? 1024, temperature: task.temperature ?? 0.4, timeoutMs: Math.min(p.timeoutMs, remaining), ...(images.length > 0 ? { images } : {}) },
          env,
          fetchImpl,
        );
        const verdict = validateOutput(text, spec);
        const ms = now() - t0;
        if (verdict.ok) {
          const wasTroubled = (states[p.id]?.failures ?? 0) > 0 || (states[p.id]?.openUntil ?? 0) > 0;
          if (wasTroubled) await persist(p.id, recordSuccess(now()));
          const a: Attempt = { provider: p.id, model: p.model, ok: true, ms };
          attempts.push(a);
          await record(trailFor(task.name, a, attempt));
          return { ok: true, source: "provider", provider: p.id, model: p.model, text: verdict.text, value: verdict.value as V, attempts, latencyMs: now() - started };
        }
        kind = "invalid_output";
        detail = verdict.reason;
      } catch (error) {
        if (error instanceof AiProviderError) {
          kind = error.kind;
          detail = error.message;
          retryAfter = error.retryAfterMs;
        } else {
          kind = "bad_response";
          detail = error instanceof Error ? error.message : "unknown error";
        }
      }
      detail = redact(detail, env, providers);
      const a: Attempt = { provider: p.id, model: p.model, ok: false, kind, detail, ms: now() - t0 };
      attempts.push(a);
      await record(trailFor(task.name, a, attempt));
      // A blocked answer or a failed check says nothing about the provider's health, so the breaker is left alone.
      if (kind !== "blocked" && kind !== "invalid_output") await persist(p.id, recordFailure(states[p.id], kind, detail, retryAfter, now(), config.breaker));
      // Only trouble that may pass by itself is retried, and only while the provider is not paused.
      if (!RETRYABLE.includes(kind) || isOpen(states[p.id], now()) || attempt >= p.retries) break;
      await sleep(BACKOFF_MS * 2 ** attempt);
    }
  }

  // Nothing usable from any provider: the template, checked like any other answer.
  const t0 = now();
  let text = "";
  try {
    text = task.template(input);
  } catch {
    /* handled by the empty check below */
  }
  const verdict = validateOutput(text, spec);
  const failures = attempts.filter((a) => !a.ok).length;
  const why = providers.length === 0 ? "no provider is configured" : `${failures} failed attempt${failures === 1 ? "" : "s"}`;
  if (verdict.ok) {
    await record({ task: task.name, provider: "template", model: null, success: true, latencyMs: now() - t0, error: why, kind: null, attempt: 0 });
    return { ok: true, source: "template", provider: "template", model: null, text: verdict.text, value: verdict.value as V, attempts, latencyMs: now() - started };
  }
  await record({ task: task.name, provider: "template", model: null, success: false, latencyMs: now() - t0, error: `template failed the checks: ${verdict.reason}`, kind: "invalid_output", attempt: 0 });
  return { ok: false, source: "none", provider: null, model: null, text: "", value: null, attempts, error: `${why}, and the template failed the checks: ${verdict.reason}`, latencyMs: now() - started };
}

