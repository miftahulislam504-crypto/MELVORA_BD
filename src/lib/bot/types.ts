/**
 * Shared types for the comment and Messenger bot (Phase 7). Pure types and constants: safe to import from the app
 * (webhook route, admin screen) and from the scheduled job in automation/bot.
 */

export type Env = Record<string, string | undefined>;
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Put on every message the bot sends. Meta repeats it in the "echo" of that message, which is how a message typed by a person in the Page inbox is told apart from ours. */
export const BOT_METADATA = "mixshop-bot";

export type BotSource = "messenger" | "fb_comment" | "ig_comment" | "echo";

export interface MessengerEvent {
  source: "messenger";
  key: string;
  /** Page-scoped id of the person. */
  psid: string;
  text: string;
  /** Quick-reply or button payload, when the person tapped one. */
  payload: string | null;
  /** The message carried a picture, sticker or file and no readable text. */
  attachment: boolean;
  at: number;
}

export interface EchoEvent {
  source: "echo";
  key: string;
  /** The person the page wrote to. */
  psid: string;
  /** true when our own bot sent it, false when a person typed it in the Page inbox. */
  byBot: boolean;
  at: number;
}

export interface CommentEvent {
  source: "fb_comment" | "ig_comment";
  key: string;
  commentId: string;
  /** The post or media the comment is on. */
  postId: string | null;
  /** Set when the comment is a reply to another comment. */
  parentId: string | null;
  authorId: string | null;
  authorName: string | null;
  text: string;
  at: number;
}

export type BotEvent = MessengerEvent | EchoEvent | CommentEvent;

export type EventStatus = "pending" | "processing" | "done" | "ignored" | "failed" | "uncertain";

/** One row of the bot_events queue. */
export interface EventRow {
  id: number;
  event: BotEvent;
  status: EventStatus;
  attempts: number;
  sendState: "sending" | "sent" | null;
  receivedAt: number;
}

export type CommentCategory = "price" | "stock" | "order" | "complaint" | "spam" | "other";

/* ------------------------------------------------------------------ order flow */

export interface OptionGroup {
  name: string;
  options: { id: number; value: string }[];
}

/** A product as the bot may talk about it. Read from the database every time, never remembered. */
export interface ProductFacts {
  id: string;
  name: string;
  slug: string;
  code: string | null;
  price: number;
  inStock: boolean;
  /** Choices that are in stock, grouped by option name (Size, Colour). Empty when the product has no options. */
  groups: OptionGroup[];
}

export interface Draft {
  productId: string;
  productName: string;
  slug: string;
  unitPrice: number;
  groups: OptionGroup[];
  chosen: { name: string; value: string; id: number }[];
  qty: number;
  name?: string;
  phone?: string;
  district?: string;
  division?: string;
  area?: string;
  address?: string;
}

export type Step = "idle" | "choose_product" | "choose_option" | "quantity" | "name" | "phone" | "district" | "area" | "address" | "confirm";

export interface FlowState {
  step: Step;
  draft?: Draft;
  /** Products offered after a search with several matches. */
  candidates?: { id: string; name: string; price: number }[];
  /** What to do with the product the person picks from `candidates`: show its price and stock, or start an order. */
  then?: "info" | "order";
  groupIndex?: number;
  /** Fixed when the order starts, so a repeated "yes" can never create a second order. */
  idemKey?: string;
  /** Wrong answers in a row on this step. */
  bad?: number;
  /** Messages in a row the bot could not make sense of. */
  unknown?: number;
}

export interface QuickReply {
  title: string;
  payload: string;
}

export interface BotReply {
  text: string;
  quickReplies?: QuickReply[];
}

export type HandoffReason = "human_requested" | "complaint" | "order_problem" | "bot_stuck" | "human_replied" | "admin";

export interface Conversation {
  id: number;
  psid: string;
  name: string | null;
  handoff: boolean;
  handoffReason: HandoffReason | null;
  needsAttention: boolean;
  state: FlowState;
  stateVersion: number;
  stateUpdatedAt: number | null;
  lastInboundAt: number | null;
  lastProductId: string | null;
  welcomedAt: number | null;
  lastMessageAt: number | null;
}

export interface ConversationPatch {
  state?: FlowState;
  handoff?: boolean;
  handoffReason?: HandoffReason | null;
  needsAttention?: boolean;
  lastProductId?: string | null;
  welcomedAt?: number;
  lastInboundAt?: number;
  lastMessageAt?: number;
  name?: string | null;
}

export interface NewMessage {
  conversationId: number;
  direction: "in" | "out";
  externalId: string | null;
  body: string;
  aiProvider?: string | null;
}

export interface CommentRecord {
  platform: "facebook" | "instagram";
  commentId: string;
  postExternalId: string | null;
  socialPostId: number | null;
  productId: string | null;
  authorId: string | null;
  authorName: string | null;
  body: string;
  category: CommentCategory | null;
  state: "received" | "replied" | "ignored" | "needs_you" | "failed";
  replyText: string | null;
  replyId: string | null;
  aiSource: string | null;
  error: string | null;
  errorKind: string | null;
}

/** Everything the bot reads and writes in the database. The Supabase version is in store.ts; tests use a plain in-memory one. */
export interface BotStore {
  /* products (read only) */
  productById(id: string): Promise<ProductFacts | null>;
  productBySlug(slug: string): Promise<ProductFacts | null>;
  productByCode(code: string): Promise<ProductFacts | null>;
  /** Visible products whose name or code contains every word, best matches first, at most `limit`. */
  searchProducts(words: string[], limit: number): Promise<ProductFacts[]>;
  /** Visible products whose name or code contains at least one of the words (any, not every). The caller ranks them. */
  searchProductsAny(words: string[], limit: number): Promise<ProductFacts[]>;
  /** The product a post was made for, by the id the platform gave the post. */
  postByExternalId(platform: "facebook" | "instagram", externalId: string): Promise<{ socialPostId: number; productId: string | null } | null>;

  /* conversations */
  conversationByPsid(psid: string): Promise<Conversation | null>;
  createConversation(psid: string, now: number): Promise<Conversation>;
  /** Changes the conversation only if its state_version is still `expectedVersion`; returns the new version, or null when someone else changed it first. */
  updateConversation(id: number, expectedVersion: number, patch: ConversationPatch): Promise<number | null>;
  /** Writes a message. Returns false when a message with the same externalId is already stored. */
  addMessage(message: NewMessage, now: number): Promise<boolean>;
  countBotMessagesSince(conversationId: number, sinceMs: number): Promise<number>;

  /* comments */
  /** Saves the comment the first time and returns false if it is already stored. */
  insertComment(record: CommentRecord, now: number): Promise<boolean>;
  updateComment(commentId: string, patch: Partial<CommentRecord>, now: number): Promise<void>;
  countCommentRepliesSince(sinceMs: number): Promise<number>;
  countRepliesToAuthorSince(platform: "facebook" | "instagram", authorId: string, sinceMs: number): Promise<number>;
  recentReplyTexts(limit: number): Promise<string[]>;
  /** Comments whose reply failed with this kind of error since the time given (used to send one alert, not one per comment). */
  countCommentFailuresSince(errorKind: string, sinceMs: number): Promise<number>;
}

export type SendErrorKind = "not_configured" | "auth" | "rate_limit" | "rejected" | "network" | "timeout" | "server" | "bad_response" | "uncertain" | "window_closed" | "unavailable";

export type SendResult = { ok: true; id: string } | { ok: false; kind: SendErrorKind; message: string; retryable: boolean; retryAfterMs?: number };

export const WINDOW_MS = 24 * 3_600_000;
/** Answer only while this much of Meta's 24 hours is left, so a reply never lands just outside the window. */
export const WINDOW_SAFETY_MS = 30 * 60_000;
