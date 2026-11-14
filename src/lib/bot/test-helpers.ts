import { runAi, type AiResult, type AiTask } from "../ai/router";
import { DEFAULT_BOT_SETTINGS, type BotSettings } from "./config";
import type { BotStore, CommentRecord, Conversation, ConversationPatch, FlowState, NewMessage, ProductFacts, SendResult } from "./types";

/** In-memory stand-ins for the tests of the bot (no database, no network). */

export const NOW = Date.parse("2026-11-10T06:00:00.000Z");
export const SITE = "https://mixshopbd.test";

export const POLO: ProductFacts = { id: "0b1f3a52-7c1e-4d27-9a55-2f6d1c8e4a10", name: "Men's Cotton Polo Shirt", slug: "mens-cotton-polo-shirt", code: "MS-4821", price: 549, inStock: true, groups: [] };
export const PANJABI: ProductFacts = {
  id: "5c2d7e90-1a3b-4c6d-8e9f-0a1b2c3d4e5f",
  name: "ছেলেদের পাঞ্জাবি",
  slug: "panjabi-1",
  code: "PJ-100",
  price: 899,
  inStock: true,
  groups: [{ name: "Size", options: [{ id: 31, value: "M" }, { id: 32, value: "L" }] }],
};
export const SOLD_OUT: ProductFacts = { id: "7d3e8fa1-2b4c-4d7e-9fa0-1b2c3d4e5f60", name: "Boat Earbuds X-200", slug: "boat-earbuds", code: "BE-200", price: 1050, inStock: false, groups: [] };

export const settings = (over: Partial<BotSettings> = {}): BotSettings => ({ ...DEFAULT_BOT_SETTINGS, enabled: true, ...over });

export class MemoryStore implements BotStore {
  products = new Map<string, ProductFacts>([POLO, PANJABI, SOLD_OUT].map((p) => [p.id, p]));
  posts: { socialPostId: number; platform: "facebook" | "instagram"; externalId: string; productId: string | null }[] = [];
  conversations = new Map<number, Conversation>();
  messages: (NewMessage & { at: number })[] = [];
  comments = new Map<string, CommentRecord & { createdAt: number; repliedAt: number | null }>();
  private nextId = 1;
  now = NOW;

  async productById(id: string) { return this.products.get(id) ?? null; }
  async productBySlug(slug: string) { return [...this.products.values()].find((p) => p.slug === slug) ?? null; }
  async productByCode(code: string) { return [...this.products.values()].find((p) => p.code?.toLowerCase() === code.toLowerCase()) ?? null; }
  async searchProducts(words: string[], limit: number) {
    const hit = (p: ProductFacts) => words.every((w) => `${p.name} ${p.code ?? ""}`.toLowerCase().includes(w.toLowerCase()));
    return [...this.products.values()].filter(hit).slice(0, limit);
  }
  async searchProductsAny(words: string[], limit: number) {
    const hit = (p: ProductFacts) => words.some((w) => `${p.name} ${p.code ?? ""}`.toLowerCase().includes(w.toLowerCase()));
    return [...this.products.values()].filter(hit).slice(0, limit);
  }
  async postByExternalId(platform: "facebook" | "instagram", externalId: string) {
    const p = this.posts.find((x) => x.platform === platform && x.externalId === externalId);
    return p ? { socialPostId: p.socialPostId, productId: p.productId } : null;
  }

  async conversationByPsid(psid: string) { return [...this.conversations.values()].find((c) => c.psid === psid) ?? null; }
  async createConversation(psid: string, now: number) {
    const c: Conversation = { id: this.nextId++, psid, name: null, handoff: false, handoffReason: null, needsAttention: false, state: { step: "idle" }, stateVersion: 0, stateUpdatedAt: null, lastInboundAt: null, lastProductId: null, welcomedAt: null, lastMessageAt: now };
    this.conversations.set(c.id, c);
    return { ...c };
  }
  async updateConversation(id: number, expectedVersion: number, patch: ConversationPatch) {
    const c = this.conversations.get(id);
    if (!c || c.stateVersion !== expectedVersion) return null;
    if (patch.state !== undefined) { c.state = patch.state; c.stateUpdatedAt = this.now; }
    if (patch.handoff !== undefined) c.handoff = patch.handoff;
    if (patch.handoffReason !== undefined) c.handoffReason = patch.handoffReason;
    if (patch.needsAttention !== undefined) c.needsAttention = patch.needsAttention;
    if (patch.lastProductId !== undefined) c.lastProductId = patch.lastProductId;
    if (patch.welcomedAt !== undefined) c.welcomedAt = patch.welcomedAt;
    if (patch.lastInboundAt !== undefined) c.lastInboundAt = patch.lastInboundAt;
    if (patch.lastMessageAt !== undefined) c.lastMessageAt = patch.lastMessageAt;
    if (patch.name !== undefined) c.name = patch.name;
    c.stateVersion += 1;
    return c.stateVersion;
  }
  async addMessage(m: NewMessage, now: number) {
    if (m.externalId && this.messages.some((x) => x.externalId === m.externalId)) return false;
    this.messages.push({ ...m, at: now });
    return true;
  }
  async countBotMessagesSince(conversationId: number, sinceMs: number) {
    return this.messages.filter((m) => m.conversationId === conversationId && m.direction === "out" && m.at >= sinceMs).length;
  }

  async insertComment(r: CommentRecord, now: number) {
    if (this.comments.has(r.commentId)) return false;
    this.comments.set(r.commentId, { ...r, createdAt: now, repliedAt: null });
    return true;
  }
  async updateComment(commentId: string, patch: Partial<CommentRecord>, now: number) {
    const c = this.comments.get(commentId);
    if (!c) return;
    Object.assign(c, patch);
    if (patch.state === "replied") c.repliedAt = now;
  }
  async countCommentRepliesSince(sinceMs: number) { return [...this.comments.values()].filter((c) => c.state === "replied" && (c.repliedAt ?? 0) >= sinceMs).length; }
  async countRepliesToAuthorSince(platform: "facebook" | "instagram", authorId: string, sinceMs: number) {
    return [...this.comments.values()].filter((c) => c.state === "replied" && c.platform === platform && c.authorId === authorId && (c.repliedAt ?? 0) >= sinceMs).length;
  }
  async recentReplyTexts(limit: number) {
    return [...this.comments.values()].filter((c) => c.state === "replied" && c.replyText).sort((a, b) => (b.repliedAt ?? 0) - (a.repliedAt ?? 0)).slice(0, limit).map((c) => c.replyText as string);
  }
  async countCommentFailuresSince(kind: string, sinceMs: number) { return [...this.comments.values()].filter((c) => c.state === "failed" && c.errorKind === kind && c.createdAt >= sinceMs).length; }

  /** Seed a conversation already in a given state. */
  async seedConversation(psid: string, state: FlowState = { step: "idle" }, over: Partial<Conversation> = {}) {
    const c = await this.createConversation(psid, this.now);
    const stored = this.conversations.get(c.id)!;
    Object.assign(stored, { state, stateUpdatedAt: this.now, lastInboundAt: this.now, ...over });
    return stored;
  }
}

/** The real router with no provider keys: every call answers from the template, so the real checks run. */
export const templateAi = <I, V = string>(task: AiTask<I>, input: I): Promise<AiResult<V>> => runAi<I, V>(task, input, { env: {} });

export interface Outbox {
  comments: { platform: string; commentId: string; message: string }[];
  messages: { psid: string; text: string; quickReplies?: string[] }[];
  alerts: string[];
}
export const outbox = (): Outbox => ({ comments: [], messages: [], alerts: [] });

export const okSend = (id = "sent_1"): SendResult => ({ ok: true, id });
