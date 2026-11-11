import type { Outcome, RunAi } from "./comments";
import { handleComment } from "./comments";
import type { BotSettings } from "./config";
import { handleEcho, handleMessenger } from "./messenger";
import type { ServiceResponse } from "../order-service";
import type { BotEvent, BotReply, BotStore, EventRow, EventStatus, SendResult } from "./types";

/**
 * Takes events from the queue and runs the right handler. Used by the webhook (right after Meta's call, for the few events it
 * carries) and by the scheduled job (for anything left over or to try again). Both build the same BotContext, so a reply is
 * worked out the same way wherever it runs.
 */

export interface EventQueue {
  /** Stores new events. Returns the ids of those that were not already in the queue (Meta repeats deliveries). */
  enqueue(events: BotEvent[], now: number): Promise<number[]>;
  /** Takes up to `limit` events that are due, or just those with the given ids, and marks them as being worked on. */
  claim(limit: number, ids?: number[]): Promise<EventRow[]>;
  /** Marks the event as going to send now. A worker that stops after this point leaves the event "uncertain", never to be sent again. */
  markSending(id: number): Promise<void>;
  finish(id: number, status: EventStatus, note: string | null, now: number, runAfter?: number): Promise<void>;
}

export interface BotContext {
  store: BotStore;
  queue: EventQueue;
  loadSettings: () => Promise<BotSettings>;
  siteUrl: string;
  now: () => number;
  ai: RunAi;
  sendComment: (platform: "facebook" | "instagram", commentId: string, message: string) => Promise<SendResult>;
  sendMessage: (psid: string, reply: BotReply) => Promise<SendResult>;
  alert: (text: string) => Promise<void>;
  placeOrder: (body: Record<string, unknown>) => Promise<ServiceResponse>;
}

const MAX_CRASH_ATTEMPTS = 3;
const CRASH_RETRY_MS = 60_000;

const STATUS: Record<Exclude<Outcome["status"], "retry">, EventStatus> = { done: "done", ignored: "ignored", failed: "failed", uncertain: "uncertain" };

async function run(row: EventRow, ctx: BotContext): Promise<Outcome> {
  const event = row.event;
  const beforeSend = () => ctx.queue.markSending(row.id);
  const alert = async (text: string) => {
    try {
      await ctx.alert(text);
    } catch {
      // An alert must never stop a reply.
    }
  };
  const settings = await ctx.loadSettings();
  switch (event.source) {
    case "fb_comment":
    case "ig_comment":
      return handleComment(event, { store: ctx.store, settings, siteUrl: ctx.siteUrl, now: ctx.now, ai: ctx.ai, send: ctx.sendComment, beforeSend, alert, attempts: row.attempts });
    case "messenger":
      return handleMessenger(event, { store: ctx.store, settings, siteUrl: ctx.siteUrl, now: ctx.now, ai: ctx.ai, send: ctx.sendMessage, beforeSend, alert, placeOrder: ctx.placeOrder, attempts: row.attempts });
    case "echo":
      return handleEcho(event, { store: ctx.store, now: ctx.now });
  }
}

/** Runs one claimed event and writes how it ended. Never throws. */
export async function processEvent(row: EventRow, ctx: BotContext): Promise<EventStatus | "retry"> {
  let outcome: Outcome;
  try {
    outcome = await run(row, ctx);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // The handler crashed (the database was unreachable, a bug). If a reply was already on its way, never send it again.
    if (row.sendState !== null) outcome = { status: "uncertain", note: `stopped while sending: ${message}` };
    else if (row.attempts < MAX_CRASH_ATTEMPTS) outcome = { status: "retry", note: message, retryAfterMs: CRASH_RETRY_MS * row.attempts };
    else outcome = { status: "failed", note: message };
  }
  const now = ctx.now();
  const note = outcome.note ? outcome.note.slice(0, 500) : null;
  try {
    if (outcome.status === "retry") {
      await ctx.queue.finish(row.id, "pending", note, now, now + outcome.retryAfterMs);
      return "retry";
    }
    await ctx.queue.finish(row.id, STATUS[outcome.status], note, now);
    return STATUS[outcome.status];
  } catch {
    // Could not even record the result: the claim timeout in bot_claim_events puts the event back or marks it uncertain.
    return "failed";
  }
}

export interface BatchResult {
  claimed: number;
  done: number;
  ignored: number;
  failed: number;
  uncertain: number;
  retry: number;
}

/** Claims due events (or the given ones) and runs them one after another. */
export async function processBatch(ctx: BotContext, options: { limit?: number; ids?: number[] } = {}): Promise<BatchResult> {
  const rows = await ctx.queue.claim(options.limit ?? 5, options.ids);
  const result: BatchResult = { claimed: rows.length, done: 0, ignored: 0, failed: 0, uncertain: 0, retry: 0 };
  for (const row of rows) {
    const status = await processEvent(row, ctx);
    if (status === "done") result.done++;
    else if (status === "ignored") result.ignored++;
    else if (status === "uncertain") result.uncertain++;
    else if (status === "retry") result.retry++;
    else result.failed++;
  }
  return result;
}
