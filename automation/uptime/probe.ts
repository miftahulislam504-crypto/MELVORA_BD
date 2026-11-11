/** Asks the live site two questions: does /api/health say the database works, and does the home page load. */
import type { CheckResult } from "./logic";

export interface ProbeOptions {
  siteUrl: string;
  attempts?: number;
  gapMs?: number;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

async function once(url: string, timeoutMs: number, fetchFn: typeof fetch): Promise<{ status: number; body: string } | { error: string }> {
  try {
    const response = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs), headers: { "User-Agent": "mix-shop-uptime/1" }, redirect: "follow" });
    return { status: response.status, body: (await response.text()).slice(0, 4000) };
  } catch (error) {
    return { error: error instanceof Error && error.name === "TimeoutError" ? `no answer within ${Math.round(timeoutMs / 1000)} s` : "could not connect" };
  }
}

export function judgeHealth(answer: Awaited<ReturnType<typeof once>>): CheckResult {
  if ("error" in answer) return { ok: false, reason: `health check: ${answer.error}` };
  if (answer.status !== 200) return { ok: false, reason: `health check answered HTTP ${answer.status}` };
  try {
    const json = JSON.parse(answer.body) as { ok?: unknown; database?: unknown };
    if (json.ok === true && json.database === true) return { ok: true, reason: "" };
    return { ok: false, reason: "health check says the database is not reachable" };
  } catch {
    return { ok: false, reason: "health check did not return JSON" };
  }
}

export function judgeHome(answer: Awaited<ReturnType<typeof once>>): CheckResult {
  if ("error" in answer) return { ok: false, reason: `home page: ${answer.error}` };
  return answer.status === 200 ? { ok: true, reason: "" } : { ok: false, reason: `home page answered HTTP ${answer.status}` };
}

/** Both checks must pass. A failure is tried again (default 3 tries, 10 s apart) before it counts, so one slow moment is not an outage. */
export async function probeSite(options: ProbeOptions): Promise<CheckResult> {
  const { siteUrl, attempts = 3, gapMs = 10_000, timeoutMs = 15_000, fetchFn = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = options;
  const base = siteUrl.replace(/\/$/, "");
  let last: CheckResult = { ok: false, reason: "not checked" };
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(gapMs);
    const health = judgeHealth(await once(`${base}/api/health`, timeoutMs, fetchFn));
    if (!health.ok) {
      last = health;
      continue;
    }
    const home = judgeHome(await once(`${base}/`, timeoutMs, fetchFn));
    if (home.ok) return home;
    last = home;
  }
  return last;
}
