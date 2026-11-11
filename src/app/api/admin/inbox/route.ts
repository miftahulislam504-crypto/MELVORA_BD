import { adminFail, adminRoute } from "@/lib/admin-auth";
import { actOnConversation, dismissComment, getInboxOverview, getThread, saveBotSettings, type ConversationAction } from "@/lib/admin-inbox";
import { validateBotSettings } from "@/lib/bot/config";
import { json, readJsonBody } from "@/lib/http";

export const dynamic = "force-dynamic";

const SETUP = "The bot tables are not set up. Run supabase/migrations/0008_bot.sql in Supabase.";

/** ?thread=12 returns the last messages of conversation 12. Without it: the overview. */
export const GET = adminRoute(async (request, { db }) => {
  const thread = new URL(request.url).searchParams.get("thread");
  if (thread !== null) {
    const id = Number(thread);
    if (!Number.isInteger(id) || id <= 0) return adminFail(400, "invalid_request", "Invalid request.");
    return json({ ok: true, messages: await getThread(db, id) });
  }
  const result = await getInboxOverview(db);
  return result.ok ? json({ ok: true, data: result.data }) : adminFail(503, "setup_needed", SETUP);
});

const CONVERSATION_ACTIONS: ConversationAction[] = ["take_over", "resume", "mark_seen"];

/**
 * { "action": "save_settings", "settings": { enabled, comments, messenger, commentsPerHour, commentsPerDay, messagesPerHour } }
 * { "action": "take_over" | "resume" | "mark_seen", "id": 12 }   a conversation: stop the bot for this person, let it answer again, or just clear the flag
 * { "action": "dismiss_comment", "id": 7 }                       a comment that needed you has been dealt with
 */
export const POST = adminRoute(async (request, { db }) => {
  const body = await readJsonBody(request, 3_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const v = body.value as { action?: unknown; id?: unknown; settings?: unknown };
  try {
    if (v.action === "save_settings") {
      const settings = validateBotSettings(v.settings);
      if (!settings.ok) return json({ ok: false, error: { code: "invalid_settings", message: "Please correct the highlighted fields." }, fieldErrors: settings.errors }, 422);
      await saveBotSettings(db, settings.value);
    } else if (typeof v.action === "string" && (CONVERSATION_ACTIONS as string[]).includes(v.action)) {
      if (typeof v.id !== "number" || !Number.isInteger(v.id) || v.id <= 0) return adminFail(400, "invalid_request", "Invalid request.");
      if (!(await actOnConversation(db, v.id, v.action as ConversationAction))) return adminFail(404, "not_found", "That conversation no longer exists.");
    } else if (v.action === "dismiss_comment") {
      if (typeof v.id !== "number" || !Number.isInteger(v.id) || v.id <= 0) return adminFail(400, "invalid_request", "Invalid request.");
      if (!(await dismissComment(db, v.id))) return adminFail(404, "not_found", "That comment is not waiting for you.");
    } else {
      return adminFail(400, "invalid_request", "Invalid request.");
    }
  } catch (error) {
    if (error instanceof Error && error.message === "setup_needed") return adminFail(503, "setup_needed", SETUP);
    throw error;
  }
  const result = await getInboxOverview(db);
  return result.ok ? json({ ok: true, data: result.data }) : adminFail(503, "setup_needed", SETUP);
});
