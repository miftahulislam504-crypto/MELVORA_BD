import type { SupabaseClient } from "@supabase/supabase-js";
import { parseBotSettings, type BotSettings } from "./config";
import type { EventQueue } from "./process";
import type { BotEvent, BotStore, CommentRecord, Conversation, ConversationPatch, EventRow, EventStatus, FlowState, HandoffReason, NewMessage, ProductFacts } from "./types";

/**
 * The bot's database access, with the service-role client (never the browser's). Used by the webhook route and by the
 * scheduled job in automation/bot. The tests use the in-memory version in test-helpers.ts instead.
 */

type Db = SupabaseClient;
type Row = Record<string, unknown>;

function check(what: string, error: { message: string; code?: string } | null): void {
  if (error) throw new Error(`${what} failed: ${error.message}`);
}
const isDuplicate = (error: { code?: string } | null): boolean => error?.code === "23505";
const iso = (ms: number): string => new Date(ms).toISOString();
const ms = (value: unknown): number | null => (typeof value === "string" && value ? Date.parse(value) : null);
/** Keeps a word safe inside a PostgREST filter string. */
const safe = (value: string): string => value.replace(/[,()*%\\:]/g, " ").replace(/\s+/g, " ").trim();

export async function loadBotSettings(db: Db): Promise<BotSettings> {
  const { data, error } = await db.from("app_settings").select("value").eq("key", "bot").maybeSingle();
  check("Loading bot settings", error);
  return parseBotSettings((data as Row | null)?.value);
}

/* ------------------------------------------------------------------ products */

const PRODUCT_COLUMNS = "id, name, slug, product_code, selling_price, in_stock, product_variants(id, option_name, option_value, in_stock)";

function asProduct(r: Row): ProductFacts | null {
  const price = Number(r.selling_price);
  if (!Number.isFinite(price) || price <= 0) return null; // no price: the bot never talks about it
  const groups = new Map<string, { id: number; value: string }[]>();
  for (const v of (Array.isArray(r.product_variants) ? r.product_variants : []) as Row[]) {
    if (v.in_stock === false || typeof v.option_value !== "string" || !v.option_value) continue;
    const name = typeof v.option_name === "string" && v.option_name ? v.option_name : "Option";
    groups.set(name, [...(groups.get(name) ?? []), { id: Number(v.id), value: v.option_value }]);
  }
  return {
    id: String(r.id),
    name: String(r.name),
    slug: String(r.slug),
    code: typeof r.product_code === "string" ? r.product_code : null,
    price,
    inStock: r.in_stock === true,
    groups: [...groups].map(([name, options]) => ({ name, options })),
  };
}

function productQuery(db: Db) {
  return db.from("products").select(PRODUCT_COLUMNS).eq("is_visible", true).eq("is_discontinued", false);
}

/* ------------------------------------------------------------------ conversations */

const CONVERSATION_COLUMNS = "id, external_user_id, display_name, handoff_to_human, handoff_reason, needs_attention, state, state_version, state_updated_at, last_inbound_at, last_product_id, welcomed_at, last_message_at";

export function asConversation(r: Row): Conversation {
  const state = typeof r.state === "object" && r.state !== null && typeof (r.state as Row).step === "string" ? (r.state as unknown as FlowState) : { step: "idle" as const };
  return {
    id: Number(r.id),
    psid: String(r.external_user_id),
    name: typeof r.display_name === "string" ? r.display_name : null,
    handoff: r.handoff_to_human === true,
    handoffReason: typeof r.handoff_reason === "string" ? (r.handoff_reason as HandoffReason) : null,
    needsAttention: r.needs_attention === true,
    state,
    stateVersion: Number(r.state_version ?? 0),
    stateUpdatedAt: ms(r.state_updated_at),
    lastInboundAt: ms(r.last_inbound_at),
    lastProductId: typeof r.last_product_id === "string" ? r.last_product_id : null,
    welcomedAt: ms(r.welcomed_at),
    lastMessageAt: ms(r.last_message_at),
  };
}

export function createBotStore(db: Db): BotStore {
  const commentColumns = (c: Partial<CommentRecord>): Row => {
    const row: Row = {};
    if (c.platform !== undefined) row.platform = c.platform;
    if (c.commentId !== undefined) row.comment_id = c.commentId;
    if (c.postExternalId !== undefined) row.post_external_id = c.postExternalId;
    if (c.socialPostId !== undefined) row.social_post_id = c.socialPostId;
    if (c.productId !== undefined) row.product_id = c.productId;
    if (c.authorId !== undefined) row.author_id = c.authorId;
    if (c.authorName !== undefined) row.author_name = c.authorName;
    if (c.body !== undefined) row.body = c.body;
    if (c.category !== undefined) row.category = c.category;
    if (c.state !== undefined) row.state = c.state;
    if (c.replyText !== undefined) row.reply_text = c.replyText;
    if (c.replyId !== undefined) row.reply_id = c.replyId;
    if (c.aiSource !== undefined) row.ai_source = c.aiSource;
    if (c.error !== undefined) row.error = c.error === null ? null : c.error.slice(0, 500);
    if (c.errorKind !== undefined) row.error_kind = c.errorKind;
    return row;
  };

  const count = async (what: string, query: PromiseLike<{ count: number | null; error: { message: string } | null }>): Promise<number> => {
    const { count: n, error } = await query;
    check(what, error);
    return n ?? 0;
  };

  return {
    async productById(id) {
      const { data, error } = await productQuery(db).eq("id", id).maybeSingle();
      check("Loading product", error);
      return data ? asProduct(data as Row) : null;
    },
    async productBySlug(slug) {
      const { data, error } = await productQuery(db).eq("slug", slug).maybeSingle();
      check("Loading product", error);
      return data ? asProduct(data as Row) : null;
    },
    async productByCode(code) {
      const { data, error } = await productQuery(db).ilike("product_code", code.replace(/[%_\\]/g, "\\$&")).limit(1);
      check("Loading product", error);
      const first = ((data ?? []) as Row[])[0];
      return first ? asProduct(first) : null;
    },
    async searchProducts(words, limit) {
      let query = productQuery(db);
      for (const word of words.map(safe).filter(Boolean)) query = query.or(`name.ilike.*${word}*,product_code.ilike.*${word}*`);
      const { data, error } = await query.order("in_stock", { ascending: false }).order("created_at", { ascending: false }).limit(limit);
      check("Searching products", error);
      return ((data ?? []) as Row[]).map(asProduct).filter((p): p is ProductFacts => p !== null);
    },
    async searchProductsAny(words, limit) {
      const terms = words.map(safe).filter(Boolean);
      if (terms.length === 0) return [];
      const query = productQuery(db).or(terms.map((word) => `name.ilike.*${word}*,product_code.ilike.*${word}*`).join(","));
      const { data, error } = await query.order("in_stock", { ascending: false }).order("created_at", { ascending: false }).limit(limit);
      check("Searching products", error);
      return ((data ?? []) as Row[]).map(asProduct).filter((p): p is ProductFacts => p !== null);
    },
    async postByExternalId(platform, externalId) {
      const { data, error } = await db.from("social_posts").select("id, product_id").eq("platform", platform).eq("external_post_id", externalId).order("created_at", { ascending: false }).limit(1);
      check("Loading post", error);
      const first = ((data ?? []) as Row[])[0];
      return first ? { socialPostId: Number(first.id), productId: typeof first.product_id === "string" ? first.product_id : null } : null;
    },

    async conversationByPsid(psid) {
      const { data, error } = await db.from("conversations").select(CONVERSATION_COLUMNS).eq("platform", "facebook").eq("external_user_id", psid).maybeSingle();
      check("Loading conversation", error);
      return data ? asConversation(data as Row) : null;
    },
    async createConversation(psid, now) {
      const { error } = await db.from("conversations").upsert({ platform: "facebook", external_user_id: psid, last_message_at: iso(now) }, { onConflict: "platform,external_user_id", ignoreDuplicates: true });
      check("Creating conversation", error);
      const { data, error: readError } = await db.from("conversations").select(CONVERSATION_COLUMNS).eq("platform", "facebook").eq("external_user_id", psid).single();
      check("Loading conversation", readError);
      return asConversation(data as Row);
    },
    async updateConversation(id, expectedVersion, patch: ConversationPatch) {
      const row: Row = { state_version: expectedVersion + 1 };
      if (patch.state !== undefined) {
        row.state = patch.state;
        row.state_updated_at = new Date().toISOString();
      }
      if (patch.handoff !== undefined) {
        row.handoff_to_human = patch.handoff;
        row.handoff_at = patch.handoff ? new Date().toISOString() : null;
      }
      if (patch.handoffReason !== undefined) row.handoff_reason = patch.handoffReason;
      if (patch.needsAttention !== undefined) row.needs_attention = patch.needsAttention;
      if (patch.lastProductId !== undefined) row.last_product_id = patch.lastProductId;
      if (patch.welcomedAt !== undefined) row.welcomed_at = iso(patch.welcomedAt);
      if (patch.lastInboundAt !== undefined) row.last_inbound_at = iso(patch.lastInboundAt);
      if (patch.lastMessageAt !== undefined) row.last_message_at = iso(patch.lastMessageAt);
      if (patch.name !== undefined) row.display_name = patch.name;
      // Only changes the row while its version is still the one we read: a second message handled at the same moment loses.
      const { data, error } = await db.from("conversations").update(row).eq("id", id).eq("state_version", expectedVersion).select("state_version");
      check("Saving conversation", error);
      return ((data ?? []) as Row[]).length === 0 ? null : expectedVersion + 1;
    },
    async addMessage(message: NewMessage, now) {
      const { error } = await db.from("messages").insert({
        conversation_id: message.conversationId,
        direction: message.direction,
        kind: "message",
        external_id: message.externalId,
        body: message.body.slice(0, 2000),
        ai_provider: message.aiProvider ?? null,
        created_at: iso(now),
      });
      if (isDuplicate(error)) return false;
      check("Saving message", error);
      return true;
    },
    countBotMessagesSince: (conversationId, sinceMs) =>
      count("Counting messages", db.from("messages").select("id", { count: "exact", head: true }).eq("conversation_id", conversationId).eq("direction", "out").gte("created_at", iso(sinceMs))),

    async insertComment(record, now) {
      const { error } = await db.from("bot_comments").insert({ ...commentColumns(record), created_at: iso(now) });
      if (isDuplicate(error)) return false;
      check("Saving comment", error);
      return true;
    },
    async updateComment(commentId, patch, now) {
      const row = commentColumns(patch);
      if (patch.state === "replied") row.replied_at = iso(now);
      const { error } = await db.from("bot_comments").update(row).eq("comment_id", commentId);
      check("Updating comment", error);
    },
    countCommentRepliesSince: (sinceMs) => count("Counting replies", db.from("bot_comments").select("id", { count: "exact", head: true }).eq("state", "replied").gte("replied_at", iso(sinceMs))),
    countRepliesToAuthorSince: (platform, authorId, sinceMs) =>
      count("Counting replies", db.from("bot_comments").select("id", { count: "exact", head: true }).eq("state", "replied").eq("platform", platform).eq("author_id", authorId).gte("replied_at", iso(sinceMs))),
    async recentReplyTexts(limit) {
      const { data, error } = await db.from("bot_comments").select("reply_text").eq("state", "replied").not("reply_text", "is", null).order("replied_at", { ascending: false }).limit(limit);
      check("Loading recent replies", error);
      return ((data ?? []) as Row[]).map((r) => String(r.reply_text));
    },
    countCommentFailuresSince: (errorKind, sinceMs) =>
      count("Counting failures", db.from("bot_comments").select("id", { count: "exact", head: true }).eq("state", "failed").eq("error_kind", errorKind).gte("created_at", iso(sinceMs))),
  };
}

/* ------------------------------------------------------------------ the queue */

const asEvent = (r: Row): EventRow => ({
  id: Number(r.id),
  event: { ...(r.payload as Record<string, unknown>), source: r.source, key: r.event_key } as BotEvent,
  status: String(r.status) as EventStatus,
  attempts: Number(r.attempts ?? 0),
  sendState: r.send_state === "sending" || r.send_state === "sent" ? r.send_state : null,
  receivedAt: ms(r.received_at) ?? 0,
});

export function createEventQueue(db: Db): EventQueue {
  return {
    async enqueue(events, now) {
      if (events.length === 0) return [];
      const rows = events.map((e) => {
        const { source, key, ...payload } = e;
        return { event_key: key, source, payload, run_after: iso(now), received_at: iso(now) };
      });
      // A delivery Meta sends again has the same event_key and is skipped here; only new events come back.
      const { data, error } = await db.from("bot_events").upsert(rows, { onConflict: "event_key", ignoreDuplicates: true }).select("id");
      check("Queueing events", error);
      return ((data ?? []) as Row[]).map((r) => Number(r.id));
    },
    async claim(limit, ids) {
      const { data, error } = await db.rpc("bot_claim_events", { p_limit: limit, p_ids: ids ?? null });
      check("Claiming events", error);
      return ((data ?? []) as Row[]).map(asEvent);
    },
    async markSending(id) {
      const { error } = await db.from("bot_events").update({ send_state: "sending" }).eq("id", id);
      check("Marking event", error);
    },
    async finish(id, status, note, now, runAfter) {
      const row: Row = { status, error: note, locked_at: null };
      if (status === "pending") {
        row.run_after = iso(runAfter ?? now);
        row.send_state = null;
      } else {
        row.processed_at = iso(now);
      }
      const { error } = await db.from("bot_events").update(row).eq("id", id);
      check("Finishing event", error);
    },
  };
}
