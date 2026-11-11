import "server-only";
import { tooManyRequests } from "./http";
import { checkRateLimits, type Check, type Hit } from "./rate-limit";
import { getAdminClient } from "./supabase";

const databaseHit: Hit = async (key, limit, windowSeconds) => {
  const { data, error } = await getAdminClient().rpc("rate_limit_hit", { p_key: key, p_limit: limit, p_window_seconds: windowSeconds });
  if (error) throw new Error(error.message);
  const result = (data ?? {}) as { allowed?: unknown; retry_after?: unknown };
  return { allowed: result.allowed !== false, retryAfter: Number(result.retry_after) || 1 };
};

/** Counts the request against the checks. Returns a 429 response to send back, or null when the request may go on. */
export async function enforceLimits(checks: Check[]): Promise<Response | null> {
  const result = await checkRateLimits(checks, {
    hit: databaseHit,
    // Any server-only secret works: it only has to make the stored keys impossible to reverse into addresses.
    secret: process.env.RATE_LIMIT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "mix-shop-bd",
    onError: (error) => console.error("[rate-limit] counter failed, letting the request through:", error instanceof Error ? error.message : error),
  });
  return result.blocked ? tooManyRequests(result.retryAfter, result.message) : null;
}
