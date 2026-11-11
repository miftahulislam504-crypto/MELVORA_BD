/**
 * Scheduled job (GitHub Actions, every 30 minutes): the bot's safety net.
 * The webhook answers most comments and messages itself, right after Meta delivers them. This job picks up what is left:
 * events beyond the few the webhook handles per delivery, events that must be tried again (a rate limit, a database hiccup),
 * and events from while the site was down. It also deletes old customer messages and comments (privacy).
 *   npm run bot                 process what is waiting, then clean up
 *   npm run bot -- --no-prune   skip the clean-up
 *   npm run bot -- --days=30    keep messages and comments for 30 days (default 60, minimum 7)
 * Answers only while Admin > Inbox is switched on.
 */
import { appendFileSync } from "node:fs";
import { buildBotContext } from "../../src/lib/bot/context";
import { processBatch, type BatchResult } from "../../src/lib/bot/process";
import { formatBotReport } from "../../src/lib/bot/report";
import type { Env } from "../../src/lib/bot/types";
import { loadLocalEnv, optionalEnv } from "../lib/env";
import { adminClient } from "../lib/supabase";
import { notifyAdmin } from "../lib/telegram";
import { RETENTION } from "../../src/lib/policies";

loadLocalEnv();

const BATCH = 5;
/** Stop starting new work after this long, so the run ends well before the workflow's timeout. */
const MAX_RUN_MS = 8 * 60_000;

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

async function main() {
  const db = adminClient();
  const ctx = buildBotContext({
    db,
    env: process.env as Env,
    siteUrl: optionalEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000"),
    alert: async (text) => {
      await notifyAdmin(text);
    },
    notifyOrder: async (n) => {
      await notifyAdmin(`🛒 New order ${n.orderNo} (Messenger bot)\n${n.customer.name} ${n.customer.phone}\nTotal: ৳${n.total}\nOpen Admin > Orders.`);
    },
  });

  const total: BatchResult = { claimed: 0, done: 0, ignored: 0, failed: 0, uncertain: 0, retry: 0 };
  const started = Date.now();
  while (Date.now() - started < MAX_RUN_MS) {
    const batch = await processBatch(ctx, { limit: BATCH });
    for (const key of Object.keys(total) as (keyof BatchResult)[]) total[key] += batch[key];
    // Events set to try again are not due yet, so they are not taken again in this run.
    if (batch.claimed === 0) break;
  }

  let pruned: Record<string, number> | null = null;
  if (!process.argv.includes("--no-prune")) {
    const days = Number.parseInt(arg("days") ?? String(RETENTION.botDays), 10);
    const { data, error } = await db.rpc("bot_prune", { p_days: Number.isFinite(days) ? days : 60 });
    if (error) console.warn(`Clean-up failed: ${error.message}`);
    else pruned = data as Record<string, number>;
  }

  const report = formatBotReport(total, pruned);
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Bot\n\n${report.replace(/\n/g, "\n\n")}\n`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
