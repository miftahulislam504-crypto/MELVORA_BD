import type { BreakerConfig, ErrorKind } from "./types";

/**
 * Circuit breaker: a provider that keeps failing is paused for a while, so the next calls skip it at once instead of
 * waiting for another timeout. After the pause ends the next call is a trial: success closes the breaker, failure pauses again (longer).
 */
export interface BreakerState {
  failures: number;
  /** Epoch milliseconds until which the provider is skipped. 0 = closed. */
  openUntil: number;
  lastKind?: string;
  lastError?: string;
  updatedAt: number;
}

export const CLOSED = (now: number): BreakerState => ({ failures: 0, openUntil: 0, updatedAt: now });

export const isOpen = (state: BreakerState | undefined, now: number): boolean => Boolean(state && state.openUntil > now);

const pause = (base: number, doublings: number, cfg: BreakerConfig) => Math.min(cfg.maxCooldownMs, base * 2 ** Math.max(0, Math.min(doublings, 20)));

/**
 * The new state after a failure.
 * - rate limit: pause at once, as long as the provider asked (at least 5 s), doubling when it keeps happening
 * - rejected key, missing model, empty balance: pause for a long time
 * - timeout, server error, network error, unusable response: pause after `failureThreshold` in a row
 * - blocked answer or invalid output: the provider itself is fine, nothing changes
 */
export function recordFailure(state: BreakerState | undefined, kind: ErrorKind, message: string, retryAfterMs: number | undefined, now: number, cfg: BreakerConfig): BreakerState {
  const prev = state ?? CLOSED(now);
  if (kind === "blocked" || kind === "invalid_output") return prev;
  const failures = prev.failures + 1;
  const note = { lastKind: kind, lastError: message.slice(0, 200), updatedAt: now };
  if (kind === "rate_limit") {
    const asked = retryAfterMs !== undefined ? Math.min(Math.max(retryAfterMs, 5000), cfg.maxCooldownMs) : cfg.rateLimitCooldownMs;
    const repeats = prev.openUntil > 0 ? Math.max(0, failures - 1) : 0;
    return { failures, openUntil: now + Math.min(cfg.maxCooldownMs, asked * 2 ** Math.min(repeats, 6)), ...note };
  }
  if (kind === "auth" || kind === "config" || kind === "quota") return { failures, openUntil: now + cfg.authCooldownMs, ...note };
  if (failures >= cfg.failureThreshold) return { failures, openUntil: now + pause(cfg.cooldownMs, failures - cfg.failureThreshold, cfg), ...note };
  return { ...prev, failures, ...note };
}

export const recordSuccess = (now: number): BreakerState => CLOSED(now);

export interface BreakerStore {
  load(ids: string[]): Promise<Record<string, BreakerState>>;
  save(id: string, state: BreakerState): Promise<void>;
}

/** Remembers state inside one process only (a script run, or one worker instance). */
export class MemoryBreakerStore implements BreakerStore {
  private states = new Map<string, BreakerState>();
  async load(ids: string[]) {
    const out: Record<string, BreakerState> = {};
    for (const id of ids) {
      const s = this.states.get(id);
      if (s) out[id] = { ...s };
    }
    return out;
  }
  async save(id: string, state: BreakerState) {
    this.states.set(id, { ...state });
  }
}
