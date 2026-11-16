/**
 * Scheduled job (every few hours from GitHub Actions):
 *  1. applies the out-of-stock rule (hide products that stayed out of stock, show them again when back),
 *  2. cleans up old data (automation/alerts/maintenance.ts),
 *  3. sends ONE Telegram message about orders that are late or contain items that went out of stock,
 *     each problem only once, and remembers what it sent.
 */
import { parseDelayed, parseUnavailable } from "../../src/lib/admin-stats";
import { adminClient } from "../lib/supabase";
import { notifyAdmin } from "../lib/telegram";
import { buildDigest } from "./digest";
import { formatMaintenance, runMaintenance } from "./maintenance";

async function main() {
  const db = adminClient();
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  const adminUrl = `${siteUrl || "https://your-shop"}/admin`;

  let stock = { hidden: 0, shown: 0, days: null as number | null };
  const rule = await db.rpc("apply_stock_visibility");
  if (rule.error) console.error("Stock rule failed:", rule.error.message);
  else {
    const r = (rule.data ?? {}) as { hidden?: number; shown?: number; auto_hide_days?: number | null };
    stock = { hidden: Number(r.hidden ?? 0), shown: Number(r.shown ?? 0), days: r.auto_hide_days ?? null };
    console.log(`Stock rule: hid ${stock.hidden}, showed ${stock.shown}.`);
  }

  // Products the stock rule hid or showed can change which product of a look-alike group the shop lists (migration 0015; missing = ignored).
  const heads = await db.rpc("refresh_group_heads");
  if (heads.error) console.log(`Look-alike groups not refreshed (is migration 0015 run?): ${heads.error.message}`);

  // Housekeeping never stops the alerts: any trouble is only logged.
  try {
    console.log(formatMaintenance(await runMaintenance(db)));
  } catch (error) {
    console.error("Clean-up crashed:", error instanceof Error ? error.message : error);
  }

  const [delayedRaw, unavailableRaw] = await Promise.all([db.rpc("admin_delayed_orders", { p_only_new: true }), db.rpc("admin_unavailable_orders", { p_only_new: true })]);
  if (delayedRaw.error || unavailableRaw.error) throw new Error(`Could not read alerts: ${(delayedRaw.error ?? unavailableRaw.error)?.message}`);
  const delayed = parseDelayed(delayedRaw.data);
  const unavailable = parseUnavailable(unavailableRaw.data);

  const text = buildDigest({ delayed, unavailable, stock, adminUrl });
  if (!text) {
    console.log("Nothing to report.");
    return;
  }
  console.log(text);

  // Mark an alert as sent only after Telegram accepted it, so a failed send is tried again on the next run.
  if (!(await notifyAdmin(text))) {
    console.log("Telegram did not accept the message (or is not configured). The alerts stay pending for the next run.");
    return;
  }
  const rows = (v: unknown) => (Array.isArray(v) ? (v as { order_id?: string; status?: string }[]) : []);
  const sent = [
    ...rows(delayedRaw.data).map((r) => ({ order_id: r.order_id, kind: "delayed", status: r.status })),
    ...rows(unavailableRaw.data).map((r) => ({ order_id: r.order_id, kind: "unavailable", status: r.status })),
  ].filter((a) => a.order_id && a.status);
  if (sent.length > 0) {
    const marked = await db.rpc("mark_order_alerts", { p: sent });
    if (marked.error) console.error("Could not remember the alerts (they may be sent again):", marked.error.message);
    else console.log(`Marked ${marked.data} alerts as sent.`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
