import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_BOT_SETTINGS } from "./config";
import { inboxReadiness, summarizeInbox, viewComment, viewConversation, type CommentRow, type ConversationRow, type MessageRow } from "./summary";

const conv = (over: Partial<ConversationRow> = {}): ConversationRow => ({ id: 1, external_user_id: "5551234567890", handoff_to_human: false, handoff_reason: null, needs_attention: false, state: { step: "idle" }, last_message_at: "2026-11-10T05:00:00Z", ...over });
const message = (over: Partial<MessageRow> = {}): MessageRow => ({ conversation_id: 1, direction: "in", body: "দাম কত?", created_at: "2026-11-10T05:00:00Z", ...over });
const comment = (over: Partial<CommentRow> = {}): CommentRow => ({ id: 1, platform: "facebook", author_name: "Rahim", body: "price?", category: "price", state: "replied", reply_text: "ধন্যবাদ", ai_source: "template", error: null, created_at: "2026-11-10T05:00:00Z", ...over });

test("a customer is shown by the end of their id only, never a full id or a name we never asked for", () => {
  const v = viewConversation(conv(), message());
  assert.equal(v.label, "Customer …7890");
  assert.ok(!JSON.stringify(v).includes("5551234567890"));
});

test("handed-over conversations carry a plain reason; an order in progress is marked", () => {
  const v = viewConversation(conv({ handoff_to_human: true, handoff_reason: "complaint", needs_attention: true, state: { step: "phone" } }), message({ direction: "out", body: "বট" }));
  assert.deepEqual([v.handoff, v.reason, v.needsAttention, v.inOrder, v.lastFrom], [true, "Complaint", true, true, "bot"]);
  assert.equal(viewConversation(conv(), null).lastFrom, null);
});

test("the overview separates what needs a person, finds each conversation's last message, and counts comments needing you", () => {
  const o = summarizeInbox({
    settings: DEFAULT_BOT_SETTINGS,
    env: { META_APP_SECRET: "x", META_WEBHOOK_VERIFY_TOKEN: "y" },
    conversations: [conv({ id: 1, needs_attention: true }), conv({ id: 2, external_user_id: "999" })],
    messages: [message({ conversation_id: 2, body: "newest" }), message({ conversation_id: 1, body: "first conversation, latest" }), message({ conversation_id: 1, body: "older" })],
    comments: [comment({ id: 1 }), comment({ id: 2, state: "needs_you" })],
    repliesLast24h: { comments: 3, messages: 7 },
    queue: { waiting: 2, uncertain: 1 },
  });
  assert.deepEqual(o.needsYou.map((c) => c.id), [1]);
  assert.equal(o.conversations.find((c) => c.id === 1)?.lastText, "first conversation, latest");
  assert.equal(o.commentsNeedingYou, 1);
  assert.deepEqual(o.queue, { waiting: 2, uncertain: 1 });
  assert.deepEqual([o.webhook.ready, o.replies.ready, o.replies.missing], [true, false, ["META_PAGE_ACCESS_TOKEN"]]);
});

test("readiness lists the names of missing secrets, never values", () => {
  const r = inboxReadiness({ META_APP_SECRET: "super-secret-value" });
  assert.deepEqual(r.webhook.missing, ["META_WEBHOOK_VERIFY_TOKEN"]);
  assert.ok(!JSON.stringify(r).includes("super-secret-value"));
  assert.deepEqual(inboxReadiness({}).webhook.missing, ["META_APP_SECRET", "META_WEBHOOK_VERIFY_TOKEN"]);
});

test("long comments and replies are cut for the screen", () => {
  const v = viewComment(comment({ body: "ক".repeat(500), reply_text: "খ".repeat(500), error: "e".repeat(500) }));
  assert.ok(v.text.length <= 240 && (v.replyText?.length ?? 0) <= 300 && (v.error?.length ?? 0) <= 200);
  assert.equal(viewComment(comment({ author_name: null })).author, "Someone");
});
