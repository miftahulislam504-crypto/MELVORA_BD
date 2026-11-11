import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseBotSettings, toStoredBot, type BotSettings } from "./bot/config";
import { summarizeInbox, type CommentRow, type ConversationRow, type InboxOverview, type MessageRow } from "./bot/summary";
import type { Env } from "./bot/types";

type Db = SupabaseClient;

const isMissingTable = (error: { code?: string; message?: string }) => error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? "");

export type InboxResult = { ok: true; data: InboxOverview } | { ok: false; setupNeeded: true };

const iso = (ms: number) => new Date(ms).toISOString();

/** Settings, who needs you, recent conversations and comments, and the queue. Never contains a secret. */
export async function getInboxOverview(db: Db, env: Env = process.env as Env, now = Date.now()): Promise<InboxResult> {
  const day = iso(now - 24 * 3_600_000);
  const count = (query: PromiseLike<{ count: number | null; error: { code?: string; message: string } | null }>) => query;
  const [settingsR, convR, msgR, comR, repliesC, repliesM, waiting, uncertain] = await Promise.all([
    db.from("app_settings").select("value").eq("key", "bot").maybeSingle(),
    db.from("conversations").select("id, external_user_id, handoff_to_human, handoff_reason, needs_attention, state, last_message_at").order("needs_attention", { ascending: false }).order("last_message_at", { ascending: false, nullsFirst: false }).limit(40),
    db.from("messages").select("conversation_id, direction, body, created_at").order("created_at", { ascending: false }).limit(150),
    db.from("bot_comments").select("id, platform, author_name, body, category, state, reply_text, ai_source, error, created_at").order("created_at", { ascending: false }).limit(40),
    count(db.from("bot_comments").select("id", { count: "exact", head: true }).eq("state", "replied").gte("replied_at", day)),
    count(db.from("messages").select("id", { count: "exact", head: true }).eq("direction", "out").gte("created_at", day)),
    count(db.from("bot_events").select("id", { count: "exact", head: true }).eq("status", "pending")),
    count(db.from("bot_events").select("id", { count: "exact", head: true }).eq("status", "uncertain")),
  ]);
  for (const result of [settingsR, convR, msgR, comR, repliesC, repliesM, waiting, uncertain]) {
    if (result.error) {
      if (isMissingTable(result.error)) return { ok: false, setupNeeded: true };
      throw new Error(`inbox overview: ${result.error.message}`);
    }
  }
  return {
    ok: true,
    data: summarizeInbox({
      settings: parseBotSettings(settingsR.data?.value),
      env,
      conversations: (convR.data ?? []) as unknown as ConversationRow[],
      messages: (msgR.data ?? []) as unknown as MessageRow[],
      comments: (comR.data ?? []) as unknown as CommentRow[],
      repliesLast24h: { comments: repliesC.count ?? 0, messages: repliesM.count ?? 0 },
      queue: { waiting: waiting.count ?? 0, uncertain: uncertain.count ?? 0 },
    }),
  };
}

export interface ThreadMessage {
  direction: "in" | "out";
  body: string;
  createdAt: string;
}

/** The last messages of one conversation, oldest first. */
export async function getThread(db: Db, conversationId: number): Promise<ThreadMessage[]> {
  const { data, error } = await db.from("messages").select("direction, body, created_at").eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(40);
  if (error) throw new Error(`thread: ${error.message}`);
  return ((data ?? []) as { direction: "in" | "out"; body: string; created_at: string }[]).reverse().map((m) => ({ direction: m.direction, body: m.body, createdAt: m.created_at }));
}

export async function saveBotSettings(db: Db, settings: BotSettings): Promise<void> {
  const { error } = await db.from("app_settings").upsert({ key: "bot", value: toStoredBot(settings), updated_at: new Date().toISOString() });
  if (error) {
    if (isMissingTable(error)) throw new Error("setup_needed");
    throw new Error(`saving bot settings: ${error.message}`);
  }
}

export type ConversationAction = "take_over" | "resume" | "mark_seen";

/**
 * Changes one conversation. The version number is bumped too, so a bot reply being worked out at the same moment
 * (from an older version of the conversation) is dropped and tried again instead of overwriting your change.
 * Returns false when there is no such conversation.
 */
export async function actOnConversation(db: Db, id: number, action: ConversationAction): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await db.from("conversations").select("state_version").eq("id", id).maybeSingle();
    if (error) throw new Error(`conversation: ${error.message}`);
    if (!data) return false;
    const version = Number((data as { state_version: number | null }).state_version ?? 0);
    const now = new Date().toISOString();
    const patch: Record<string, unknown> =
      action === "take_over"
        ? { handoff_to_human: true, handoff_reason: "admin", handoff_at: now, needs_attention: false, state: { step: "idle" }, state_updated_at: now }
        : action === "resume"
          ? { handoff_to_human: false, handoff_reason: null, handoff_at: null, needs_attention: false, state: { step: "idle" }, state_updated_at: now }
          : { needs_attention: false };
    const { data: updated, error: updateError } = await db.from("conversations").update({ ...patch, state_version: version + 1 }).eq("id", id).eq("state_version", version).select("id");
    if (updateError) throw new Error(`conversation: ${updateError.message}`);
    if ((updated ?? []).length > 0) return true;
  }
  throw new Error("The conversation kept changing. Please try again.");
}

/** Marks a comment that needed you as dealt with. Returns false when it is not waiting for you. */
export async function dismissComment(db: Db, id: number): Promise<boolean> {
  const { data, error } = await db.from("bot_comments").update({ state: "ignored", error: null }).eq("id", id).eq("state", "needs_you").select("id");
  if (error) throw new Error(`comment: ${error.message}`);
  return (data ?? []).length > 0;
}
