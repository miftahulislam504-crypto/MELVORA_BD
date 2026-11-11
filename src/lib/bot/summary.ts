import type { BotSettings } from "./config";
import type { CommentCategory, Env, HandoffReason } from "./types";

/** What Admin > Inbox shows, worked out from database rows. Pure, so it is tested without a database. */

export interface ConversationRow {
  id: number;
  external_user_id: string;
  handoff_to_human: boolean;
  handoff_reason: string | null;
  needs_attention: boolean;
  state: { step?: string } | null;
  last_message_at: string | null;
}

export interface MessageRow {
  conversation_id: number;
  direction: "in" | "out";
  body: string;
  created_at: string;
}

export interface CommentRow {
  id: number;
  platform: "facebook" | "instagram";
  author_name: string | null;
  body: string;
  category: CommentCategory | null;
  state: "received" | "replied" | "ignored" | "needs_you" | "failed";
  reply_text: string | null;
  ai_source: string | null;
  error: string | null;
  created_at: string;
}

export const REASON_LABEL: Record<HandoffReason, string> = {
  human_requested: "Asked for a person",
  complaint: "Complaint",
  order_problem: "Order needs you",
  bot_stuck: "Bot could not understand",
  human_replied: "You replied from the Page inbox",
  admin: "Taken over by you",
};

export interface ConversationView {
  id: number;
  label: string;
  handoff: boolean;
  reason: string | null;
  needsAttention: boolean;
  /** Set while the customer is in the middle of an order. */
  inOrder: boolean;
  lastMessageAt: string | null;
  lastFrom: "customer" | "bot" | null;
  lastText: string | null;
}

export interface CommentView {
  id: number;
  platform: "facebook" | "instagram";
  author: string;
  text: string;
  category: CommentCategory | null;
  state: CommentRow["state"];
  replyText: string | null;
  aiSource: string | null;
  error: string | null;
  createdAt: string;
}

export interface Readiness {
  ready: boolean;
  missing: string[];
}

export interface InboxOverview {
  settings: BotSettings;
  /** Meta can deliver comments and messages to the website. */
  webhook: Readiness;
  /** The bot can answer on the Page. */
  replies: Readiness;
  repliesLast24h: { comments: number; messages: number };
  /** Events waiting for the scheduled job, and events whose reply may or may not have gone out. */
  queue: { waiting: number; uncertain: number };
  needsYou: ConversationView[];
  conversations: ConversationView[];
  comments: CommentView[];
  commentsNeedingYou: number;
}

const present = (env: Env, names: string[]): Readiness => {
  const missing = names.filter((n) => !env[n]);
  return { ready: missing.length === 0, missing };
};

/** Names of missing secrets only, never values. */
export function inboxReadiness(env: Env): { webhook: Readiness; replies: Readiness } {
  return { webhook: present(env, ["META_APP_SECRET", "META_WEBHOOK_VERIFY_TOKEN"]), replies: present(env, ["META_PAGE_ACCESS_TOKEN"]) };
}

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function viewConversation(row: ConversationRow, last: MessageRow | null): ConversationView {
  const reason = row.handoff_reason as HandoffReason | null;
  return {
    id: row.id,
    label: `Customer …${row.external_user_id.slice(-4)}`,
    handoff: row.handoff_to_human,
    reason: reason ? (REASON_LABEL[reason] ?? reason) : null,
    needsAttention: row.needs_attention,
    inOrder: Boolean(row.state?.step && row.state.step !== "idle"),
    lastMessageAt: row.last_message_at,
    lastFrom: last ? (last.direction === "in" ? "customer" : "bot") : null,
    lastText: last ? clip(last.body, 160) : null,
  };
}

export function viewComment(row: CommentRow): CommentView {
  return {
    id: row.id,
    platform: row.platform,
    author: row.author_name ?? "Someone",
    text: clip(row.body, 240),
    category: row.category,
    state: row.state,
    replyText: row.reply_text ? clip(row.reply_text, 300) : null,
    aiSource: row.ai_source,
    error: row.error ? clip(row.error, 200) : null,
    createdAt: row.created_at,
  };
}

export function summarizeInbox(input: {
  settings: BotSettings;
  env: Env;
  conversations: ConversationRow[];
  /** Newest first. */
  messages: MessageRow[];
  comments: CommentRow[];
  repliesLast24h: { comments: number; messages: number };
  queue: { waiting: number; uncertain: number };
}): InboxOverview {
  const lastByConversation = new Map<number, MessageRow>();
  for (const m of input.messages) if (!lastByConversation.has(m.conversation_id)) lastByConversation.set(m.conversation_id, m);
  const views = input.conversations.map((c) => viewConversation(c, lastByConversation.get(c.id) ?? null));
  const comments = input.comments.map(viewComment);
  return {
    settings: input.settings,
    ...inboxReadiness(input.env),
    repliesLast24h: input.repliesLast24h,
    queue: input.queue,
    needsYou: views.filter((v) => v.needsAttention),
    conversations: views,
    comments,
    commentsNeedingYou: comments.filter((c) => c.state === "needs_you").length,
  };
}
