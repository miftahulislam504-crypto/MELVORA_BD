import { getCloudflareContext } from "@opennextjs/cloudflare";
import { buildBotContext } from "@/lib/bot/context";
import { parseWebhook } from "@/lib/bot/parse";
import { processBatch } from "@/lib/bot/process";
import { verifyMetaSignature, webhookChallenge } from "@/lib/bot/signature";
import type { Env } from "@/lib/bot/types";
import { siteConfig } from "@/lib/config";
import { json } from "@/lib/http";
import { getAdminClient } from "@/lib/supabase";
import { sendOrderAlert } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/** Meta's calls are small. Anything bigger is not from Meta. */
const MAX_BODY_BYTES = 512 * 1024;
/**
 * How many new events are answered right away, inside this request. A Cloudflare Worker may make a limited number of outgoing
 * calls per request, and every event costs several (database, AI, Meta), so the rest wait for the scheduled job in
 * automation/bot (GitHub Actions), which picks up everything still in the queue.
 */
const INLINE_EVENTS = 2;

/** Tells the admin chat. Never throws. */
async function alertTeam(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;
  try {
    await fetch(`${process.env.TELEGRAM_API_BASE || "https://api.telegram.org"}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 3500) }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // An alert must never stop the bot.
  }
}

/** Keeps working after the answer to Meta has gone out. Falls back to waiting for it where there is no Cloudflare context (local development). */
async function inBackground(work: Promise<unknown>): Promise<void> {
  try {
    getCloudflareContext().ctx.waitUntil(work);
  } catch {
    await work;
  }
}

/** Meta checks a new webhook address with this call. */
export async function GET(request: Request) {
  const challenge = webhookChallenge(new URL(request.url).searchParams, process.env.META_WEBHOOK_VERIFY_TOKEN);
  if (challenge === null) return new Response("Forbidden", { status: 403 });
  return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

/**
 * Meta delivers comments and Messenger messages here. The call is trusted only if its signature matches the app secret.
 * Events are written to the bot_events queue first and only then is Meta answered with 200, so nothing is lost; the
 * answering itself happens after the response. If the queue cannot be written, Meta gets a 500 and sends the delivery again.
 */
export async function POST(request: Request) {
  const secret = process.env.META_APP_SECRET;
  // Without the app secret nothing can be checked, so nothing is accepted.
  if (!secret) return json({ ok: false }, 503);

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return json({ ok: false }, 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ ok: false }, 413);

  if (!(await verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), secret))) return json({ ok: false }, 401);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false }, 400);
  }

  const { events } = parseWebhook(body, { selfIds: [process.env.META_PAGE_ID ?? "", process.env.META_IG_USER_ID ?? ""].filter(Boolean) });
  if (events.length === 0) return json({ ok: true, queued: 0 });

  try {
    const db = getAdminClient();
    const ctx = buildBotContext({ db, env: process.env as Env, siteUrl: siteConfig.url, alert: alertTeam, notifyOrder: sendOrderAlert });
    const ids = await ctx.queue.enqueue(events, Date.now());
    if (ids.length > 0) await inBackground(processBatch(ctx, { ids: ids.slice(0, INLINE_EVENTS), limit: INLINE_EVENTS }).catch((error) => console.error("[bot] background run failed:", error instanceof Error ? error.message : error)));
    return json({ ok: true, queued: ids.length });
  } catch (error) {
    console.error("[bot] could not queue events:", error instanceof Error ? error.message : error);
    return json({ ok: false }, 500);
  }
}
