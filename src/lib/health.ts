/**
 * What /api/health says. Anyone can call it (uptime monitors do), so the public answer is only "is the shop working":
 * ok and database. The details (which integrations have keys, the last supplier sync) need the HEALTH_TOKEN secret,
 * because a list of what is configured helps an attacker and means nothing to a monitor.
 */
import { safeEqual } from "./bot/signature";

export interface HealthInput {
  databaseUp: boolean;
  time: Date;
  /** Only used when the caller proved they may see details. */
  detail: { app: string; phase: number; integrations: Record<string, boolean>; lastSync: unknown } | null;
}

export interface HealthAnswer {
  status: 200 | 503;
  body: Record<string, unknown>;
}

export function buildHealth(input: HealthInput): HealthAnswer {
  const body: Record<string, unknown> = { ok: input.databaseUp, database: input.databaseUp, time: input.time.toISOString() };
  if (input.detail) Object.assign(body, input.detail);
  return { status: input.databaseUp ? 200 : 503, body };
}

/** True only when HEALTH_TOKEN is set (16+ characters) and the request carries exactly that as a Bearer token. */
export function maySeeHealthDetail(authorization: string | null, healthToken: string | undefined): boolean {
  if (!healthToken || healthToken.length < 16) return false;
  const match = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  return Boolean(match) && safeEqual(match![1], healthToken);
}
