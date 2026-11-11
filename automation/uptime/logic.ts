/**
 * Decides what the uptime check should tell the owner. Pure, so it is tested without a network.
 * Rules: one alert when the site goes down, a reminder every 6 hours while it stays down, one message when it is back.
 */

export interface UptimeState {
  down_since: string | null;
  last_alert_at: string | null;
}

export interface CheckResult {
  ok: boolean;
  /** Short plain reason, only used when not ok. */
  reason: string;
}

export type Alert = "down" | "still_down" | "recovered";

export const REMINDER_HOURS = 6;

export function readState(value: unknown): UptimeState {
  const v = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const date = (x: unknown) => (typeof x === "string" && !Number.isNaN(Date.parse(x)) ? x : null);
  return { down_since: date(v.down_since), last_alert_at: date(v.last_alert_at) };
}

/**
 * `state` is null when it could not be read (the database may be the very thing that is down). Then there is no memory
 * of earlier alerts, so a down alert is sent at most once every 3 hours, in the first 15 minutes of that hour, instead of every run.
 */
export function decide(state: UptimeState | null, result: CheckResult, now: Date): { alert: Alert | null; next: UptimeState | null } {
  if (state === null) {
    const slot = !result.ok && now.getUTCHours() % 3 === 0 && now.getUTCMinutes() < 15;
    return { alert: slot ? "down" : null, next: null };
  }
  if (result.ok) {
    return state.down_since ? { alert: "recovered", next: { down_since: null, last_alert_at: null } } : { alert: null, next: state };
  }
  if (!state.down_since) return { alert: "down", next: { down_since: now.toISOString(), last_alert_at: now.toISOString() } };
  const last = state.last_alert_at ? Date.parse(state.last_alert_at) : 0;
  if (now.getTime() - last >= REMINDER_HOURS * 3_600_000) return { alert: "still_down", next: { ...state, last_alert_at: now.toISOString() } };
  return { alert: null, next: state };
}

export function describeDuration(from: string, to: Date): string {
  const minutes = Math.max(0, Math.round((to.getTime() - Date.parse(from)) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ${minutes % 60} min` : `${Math.floor(hours / 24)} days`;
}

export function alertText(alert: Alert, siteUrl: string, result: CheckResult, state: UptimeState | null, now: Date): string {
  if (alert === "recovered") return `✅ ${siteUrl} is back up${state?.down_since ? ` after ${describeDuration(state.down_since, now)}` : ""}.`;
  const since = state?.down_since ? ` (down for ${describeDuration(state.down_since, now)})` : "";
  return `🔴 ${siteUrl} is ${alert === "still_down" ? "STILL " : ""}not working${alert === "still_down" ? since : ""}: ${result.reason}`;
}
