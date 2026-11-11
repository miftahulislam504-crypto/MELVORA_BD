/**
 * Uptime check (GitHub Actions, every 15 minutes). Backup for a free monitor such as UptimeRobot:
 * it tells you on Telegram when the shop stops working, once, with a reminder every 6 hours, and when it is back.
 * The run fails (red) while the site is down, so GitHub also emails you.
 */
import { loadLocalEnv, requireEnv } from "../lib/env";
import { adminClient } from "../lib/supabase";
import { notifyAdmin } from "../lib/telegram";
import { alertText, decide, readState, type UptimeState } from "./logic";
import { probeSite } from "./probe";

async function loadState(): Promise<UptimeState | null> {
  try {
    const { data, error } = await adminClient().from("app_settings").select("value").eq("key", "uptime").maybeSingle();
    return error ? null : readState(data?.value);
  } catch {
    return null;
  }
}

async function saveState(state: UptimeState): Promise<void> {
  try {
    await adminClient().from("app_settings").upsert({ key: "uptime", value: state, updated_at: new Date().toISOString() });
  } catch {
    // The next run decides again; at worst one alert repeats.
  }
}

async function main() {
  loadLocalEnv();
  const siteUrl = requireEnv("NEXT_PUBLIC_SITE_URL").replace(/\/$/, "");
  const result = await probeSite({ siteUrl });
  const now = new Date();
  const state = await loadState();
  const { alert, next } = decide(state, result, now);

  console.log(result.ok ? `${siteUrl} is up.` : `${siteUrl} is DOWN: ${result.reason}`);
  if (alert) {
    const sent = await notifyAdmin(alertText(alert, siteUrl, result, state, now));
    console.log(sent ? `Telegram alert sent (${alert}).` : `Telegram did not accept the alert (${alert}) or is not configured.`);
  }
  if (next && JSON.stringify(next) !== JSON.stringify(state)) await saveState(next);
  if (!result.ok) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
