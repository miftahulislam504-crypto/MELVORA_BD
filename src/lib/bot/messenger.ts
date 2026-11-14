import type { ServiceResponse } from "../order-service";
import { shippingConfig } from "../shipping";
import { COMMENT_CATEGORIES, classifyByKeywords, classifyTask, type ClassifyInput, type CommentCategory } from "../ai/tasks";
import type { RunAi, Outcome } from "./comments";
import type { BotSettings } from "./config";
import { CANCELLED_REPLY, HANDOFF_REPLY, STUCK_REPLY, continueOrder, offerCandidates, orderBody, startOrder, taka, type FlowResult } from "./flow";
import { asksDeliveryCost, extractProductRef, hasLetters, isGreeting, wantsHuman } from "./text";
import { WINDOW_MS, WINDOW_SAFETY_MS, type BotReply, type BotStore, type Conversation, type ConversationPatch, type EchoEvent, type FlowState, type HandoffReason, type MessengerEvent, type ProductFacts, type SendResult } from "./types";

/**
 * Messenger. One person writes, the bot answers, in one pass:
 *  1. the message is stored; the conversation is read (or created);
 *  2. nothing is answered when the bot is off, a person has taken over, the 24 hour window is nearly shut, or the bot has
 *     already sent as many messages this hour as the limit allows (a loop breaker);
 *  3. the answer is worked out: the order flow if one is under way, otherwise what the person asked for. Prices and stock
 *     are written by code from the database; the AI is used only to sort a message that keyword rules cannot sort;
 *  4. the new state is saved first (guarded by a version number, so two messages arriving together cannot both answer),
 *     then the reply is sent. A reply that cannot be sent flags the conversation for a person instead of being retried,
 *     because the state has already moved on.
 * A person asking for a human, a complaint, or an order the system refused, hands the conversation to the team:
 * the bot goes quiet for that person until someone presses "Resume bot" in Admin > Inbox.
 */

export interface MessengerDeps {
  store: BotStore;
  settings: BotSettings;
  siteUrl: string;
  now: () => number;
  ai: RunAi;
  send: (psid: string, reply: BotReply) => Promise<SendResult>;
  beforeSend: () => Promise<void>;
  alert: (text: string) => Promise<void>;
  /** Places an order through the same code as the website (submitOrder). */
  placeOrder: (body: Record<string, unknown>) => Promise<ServiceResponse>;
  attempts: number;
  /** A short random string for order keys. Replaced in tests. */
  nonce?: () => string;
}

export const SHOP_NAME = "MELVORA BD";
/** A saved order flow older than this is dropped; the person has moved on. */
export const STATE_TTL_MS = 6 * 3_600_000;
const WELCOME_REPEAT_MS = 6 * 3_600_000;
const MAX_CONFLICT_ATTEMPTS = 5;
/** An echo this soon after one of our own messages is assumed to be that message. */
export const ECHO_GRACE_MS = 30_000;

const HUMAN_BUTTON = { title: "মানুষের সাথে কথা", payload: "HUMAN" };

export const WELCOME: BotReply = {
  text: `আসসালামু আলাইকুম! ${SHOP_NAME}-এ স্বাগতম। আমি আপনাকে কীভাবে সাহায্য করতে পারি?\nপণ্যের নাম, কোড বা সাইটের লিংক পাঠালে দাম ও স্টক জানিয়ে দেব।`,
  quickReplies: [{ title: "পণ্যের দাম জানুন", payload: "PRICE" }, { title: "অর্ডার করতে চাই", payload: "ORDER" }, HUMAN_BUTTON],
};
const ASK_PRODUCT: BotReply = { text: "কোন পণ্যটির কথা বলছেন? পণ্যের নাম, কোড বা সাইটের লিংক পাঠান।", quickReplies: [HUMAN_BUTTON] };
const FALLBACK: BotReply = { text: "আমি ঠিক বুঝতে পারিনি। পণ্যের নাম, কোড বা সাইটের লিংক পাঠালে দাম ও স্টক জানাতে পারব।", quickReplies: [{ title: "অর্ডার করতে চাই", payload: "ORDER" }, HUMAN_BUTTON] };
const NO_PICTURE: BotReply = { text: "ছবি দেখে পণ্য চিনতে পারছি না। পণ্যের নাম, কোড বা সাইটের লিংক পাঠান।", quickReplies: [HUMAN_BUTTON] };
const NOT_AVAILABLE: BotReply = { text: "দুঃখিত, পণ্যটি এখন পাওয়া যাচ্ছে না। অন্য পণ্যের নাম, কোড বা লিংক পাঠান।", quickReplies: [HUMAN_BUTTON] };
const NOT_STOCKED: BotReply = { text: "এই ধরনের পণ্য এখন খুঁজে পাইনি। অন্য নামে লিখে দেখুন, অথবা পণ্যের কোড বা সাইটের লিংক পাঠান।", quickReplies: [HUMAN_BUTTON] };
const NOT_FOUND: BotReply = { text: "এই পণ্যটি খুঁজে পাইনি। নাম বা কোডটি আবার দেখে পাঠান, অথবা সাইটের লিংক দিন।", quickReplies: [HUMAN_BUTTON] };

const isPlaceholderSite = (url: string): boolean => !url || /localhost|127\.0\.0\.1|example\./i.test(url);
const link = (siteUrl: string, path: string): string | null => (isPlaceholderSite(siteUrl) ? null : `${siteUrl.replace(/\/+$/, "")}${path}`);

export function deliveryReply(): BotReply {
  return { text: `ডেলিভারি চার্জ: ঢাকার ভেতরে ${taka(shippingConfig.insideDhakaFee)}, ঢাকার বাইরে ${taka(shippingConfig.outsideDhakaFee)}। পেমেন্ট ক্যাশ অন ডেলিভারি।`, quickReplies: [{ title: "অর্ডার করতে চাই", payload: "ORDER" }, HUMAN_BUTTON] };
}

/** Price and stock for a product, written from the database row. */
export function productReply(p: ProductFacts, siteUrl: string): BotReply {
  const lines = [p.name, `দাম: ${taka(p.price)}`, p.inStock ? "স্টকে আছে" : "এখন স্টকে নেই"];
  if (p.inStock) for (const g of p.groups) lines.push(`${g.name}: ${g.options.map((o) => o.value).join(", ")}`);
  const url = link(siteUrl, `/product/${p.slug}?utm_source=messenger`);
  if (url) lines.push(url);
  return {
    text: lines.join("\n"),
    quickReplies: p.inStock ? [{ title: "অর্ডার করতে চাই", payload: `ORDER:${p.id}` }, HUMAN_BUTTON] : [{ title: "অন্য পণ্য", payload: "MENU" }, HUMAN_BUTTON],
  };
}

const HANDOFF_TEXT: Record<HandoffReason, string> = {
  human_requested: "The customer asked for a person.",
  complaint: "The customer is complaining.",
  order_problem: "An order could not be placed by the bot.",
  bot_stuck: "The bot could not understand the customer.",
  human_replied: "A person replied from the Page inbox.",
  admin: "Taken over from Admin > Inbox.",
};

interface Decision {
  state: FlowState;
  replies: BotReply[];
  handoff?: { reason: HandoffReason; alert?: string };
  lastProductId?: string | null;
  welcomed?: boolean;
  note?: string;
}

const idle = (over: Partial<FlowState> = {}): FlowState => ({ step: "idle", ...over });

/* ------------------------------------------------------------------ finding the product */

const MAX_CANDIDATES = 5;

/** How many of the typed words a product's name or code holds; a word counts when it, or its English form, appears. */
const wordHits = (p: ProductFacts, words: string[], english: string[]): number => {
  const hay = `${p.name} ${p.code ?? ""}`.normalize("NFC").toLowerCase();
  return words.filter((w, i) => hay.includes(w.toLowerCase()) || hay.includes((english[i] ?? w).toLowerCase())).length;
};

/**
 * Last resort when no product holds every word ("electric kettle liter black" against "Bajaj Electric Kettle 2-Liter"):
 * the products holding the most words, if that is at least half of them. One product is the answer, several are offered as a list.
 */
async function closestProducts(words: string[], english: string[], store: BotStore): Promise<ProductFacts[]> {
  const pool = await store.searchProductsAny([...new Set([...words, ...english])], 30);
  const scored = pool.map((p) => ({ p, hits: wordHits(p, words, english) }));
  const best = Math.max(0, ...scored.map((x) => x.hits));
  if (best < Math.ceil(words.length / 2)) return [];
  return scored.filter((x) => x.hits === best).map((x) => x.p).slice(0, MAX_CANDIDATES);
}

async function resolveProduct(text: string, store: BotStore): Promise<{ product: ProductFacts | null; candidates: ProductFacts[]; explicit: boolean }> {
  const ref = extractProductRef(text);
  const explicit = Boolean(ref.slug || ref.code);
  if (ref.slug) {
    const p = await store.productBySlug(ref.slug);
    if (p) return { product: p, candidates: [], explicit };
  }
  if (ref.code) {
    const p = await store.productByCode(ref.code);
    if (p) return { product: p, candidates: [], explicit };
    // A code of digits only may be the tail of a longer code ("3913" for "MS-3913").
    if (/^\d+$/.test(ref.code)) {
      const found = await store.searchProducts([ref.code], MAX_CANDIDATES);
      if (found.length === 1) return { product: found[0], candidates: [], explicit };
      if (found.length > 1) return { product: null, candidates: found, explicit };
    }
  }
  if (ref.words.length > 0) {
    // As typed first (a product may be named in Bengali), then with Bengali kinds written in English (most names are English).
    const attempts = [ref.words, ...(ref.english.some((w, i) => w !== ref.words[i]) ? [ref.english] : [])];
    for (const words of attempts) {
      const found = await store.searchProducts(words, MAX_CANDIDATES);
      if (found.length === 1) return { product: found[0], candidates: [], explicit };
      if (found.length > 1) return { product: null, candidates: found, explicit };
    }
    if (ref.words.length > 1) {
      const close = await closestProducts(ref.words, ref.english, store);
      if (close.length === 1) return { product: close[0], candidates: [], explicit };
      if (close.length > 1) return { product: null, candidates: close, explicit };
    }
  }
  return { product: null, candidates: [], explicit };
}

/* ------------------------------------------------------------------ order placed */

function orderPlaced(res: ServiceResponse, siteUrl: string): BotReply {
  const total = Number(res.body.total);
  const track = link(siteUrl, "/track");
  return {
    text: [
      "আপনার অর্ডার গ্রহণ করা হয়েছে।",
      `অর্ডার নম্বর: ${String(res.body.orderNo)}`,
      `মোট: ${taka(total)} (ক্যাশ অন ডেলিভারি)`,
      ...(track ? [`অর্ডারের অবস্থা দেখতে ${track} পেজে অর্ডার নম্বর ও মোবাইল নম্বর দিন।`] : []),
      "ধন্যবাদ!",
    ].join("\n"),
  };
}

async function placeOrder(state: FlowState, deps: MessengerDeps, who: string): Promise<Decision> {
  const draft = state.draft;
  if (!draft || !state.idemKey) return { state: idle(), replies: [CANCELLED_REPLY] };
  const res = await deps.placeOrder(orderBody(draft, state.idemKey));
  if (res.body.ok === true) return { state: idle(), replies: [orderPlaced(res, deps.siteUrl)], lastProductId: draft.productId };
  const code = String((res.body.error as { code?: string } | undefined)?.code ?? "server_error");
  if (code === "price_changed") return { state: idle(), replies: [{ text: "দুঃখিত, এর মধ্যে পণ্যের দাম বদলে গেছে, তাই অর্ডারটি করা হয়নি। নতুন দাম দেখে আবার অর্ডার করতে পণ্যের নাম, কোড বা লিংক পাঠান।" }] };
  if (["out_of_stock", "product_unavailable", "no_price", "variant_unavailable", "variant_required"].includes(code)) return { state: idle(), replies: [{ text: "দুঃখিত, পণ্যটি বা আপনার বেছে নেওয়া অপশনটি এখন পাওয়া যাচ্ছে না, তাই অর্ডারটি করা হয়নি। অন্য পণ্যের নাম, কোড বা লিংক পাঠান।" }] };
  if (code === "rate_limited") return { state: idle(), replies: [{ text: "এই মোবাইল নম্বর থেকে এখন অনেকগুলো অর্ডার করা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পরে আবার চেষ্টা করুন।" }] };
  // Anything else: a person finishes the order. The alert carries everything the customer typed.
  const summary = [`Product: ${draft.productName}${draft.chosen.length ? ` (${draft.chosen.map((c) => `${c.name}: ${c.value}`).join(", ")})` : ""} x ${draft.qty}`, `Name: ${draft.name}`, `Phone: ${draft.phone}`, `Address: ${draft.address}, ${draft.area}, ${draft.district}`].join("\n");
  return { state: idle(), replies: [HANDOFF_REPLY], handoff: { reason: "order_problem", alert: `${who}\nThe bot could not place this order (${code}). Please place it by hand:\n${summary}` } };
}

/* ------------------------------------------------------------------ deciding the answer */

async function decide(conv: Conversation, event: MessengerEvent, deps: MessengerDeps): Promise<Decision> {
  const { store, now, siteUrl } = deps;
  const at = now();
  const text = event.text;
  const payload = event.payload ?? "";
  const who = `Messenger: ${conv.name ?? conv.psid}`;
  const nonce = deps.nonce ?? (() => Math.random().toString(36).slice(2, 8).padEnd(6, "0"));
  const idemKey = () => `bot${conv.id}-${at.toString(36)}-${nonce()}`.padEnd(16, "0").slice(0, 64);

  const state: FlowState = conv.state.step !== "idle" && conv.stateUpdatedAt !== null && at - conv.stateUpdatedAt > STATE_TTL_MS ? idle() : conv.state;

  const fromFlow = async (r: FlowResult): Promise<Decision> => {
    const a = r.action;
    if (!a) return { state: r.state, replies: r.replies };
    if (a.type === "place_order") return placeOrder(state, deps, who);
    if (a.type === "handoff") return { state: r.state, replies: r.replies, handoff: { reason: a.reason, alert: `${who}\n${HANDOFF_TEXT[a.reason]}\nLast message: ${text.slice(0, 200)}` } };
    if (a.type === "cancelled") return { state: idle(), replies: r.replies };
    return loadProduct(a.productId, a.then);
  };

  const loadProduct = async (id: string, then: "info" | "order"): Promise<Decision> => {
    const p = await store.productById(id);
    if (!p) return { state: idle(), replies: [NOT_AVAILABLE] };
    if (then === "info") return { state: idle(), replies: [productReply(p, siteUrl)], lastProductId: p.id };
    const started = startOrder(p, idemKey());
    return { state: started.state, replies: started.replies, lastProductId: p.id };
  };

  if (state.step !== "idle") return fromFlow(continueOrder(state, { text, payload }));

  // From here on no order is under way.
  if (payload === "HUMAN" || wantsHuman(text)) return { state: idle(), replies: [HANDOFF_REPLY], handoff: { reason: "human_requested", alert: `${who}\n${HANDOFF_TEXT.human_requested}\nLast message: ${text.slice(0, 200)}` } };

  const orderFor = /^ORDER:(.+)$/.exec(payload)?.[1];
  if (orderFor) return loadProduct(orderFor, "order");

  const unknownBefore = state.unknown ?? 0;
  const welcome = (): Decision => ({ state: idle(), replies: [WELCOME], welcomed: true });
  const repeated = conv.welcomedAt !== null && at - conv.welcomedAt < WELCOME_REPEAT_MS;

  if (payload === "GET_STARTED" || payload === "MENU") return welcome();
  if (payload === "ORDER" || payload === "PRICE") return { state: idle(), replies: [ASK_PRODUCT] };

  const ref = extractProductRef(text);
  const hasRef = Boolean(ref.slug || ref.code || ref.words.length > 0);
  if (isGreeting(text) && !hasRef) return repeated ? { state: idle(), replies: [{ text: "জি, বলুন। পণ্যের নাম, কোড বা সাইটের লিংক পাঠালে দাম ও স্টক জানিয়ে দেব।", quickReplies: [HUMAN_BUTTON] }] } : welcome();
  if (asksDeliveryCost(text)) return { state: idle(), replies: [deliveryReply()] };
  if (event.attachment && !text) return { state: idle(), replies: [NO_PICTURE] };

  const found = await resolveProduct(text, store);
  let category: CommentCategory = classifyByKeywords(text);
  if (category === "other" && !found.product && found.candidates.length === 0 && hasLetters(text) && text.length >= 3) {
    // The rules found nothing: ask the AI. A wrong or missing answer just leaves it as "other".
    const sorted = await deps.ai<ClassifyInput, { category?: string }>(classifyTask, { text });
    const raw = sorted.value?.category;
    if ((COMMENT_CATEGORIES as readonly string[]).includes(raw ?? "")) category = raw as CommentCategory;
  }

  if (category === "complaint") return { state: idle(), replies: [HANDOFF_REPLY], handoff: { reason: "complaint", alert: `${who}\n${HANDOFF_TEXT.complaint}\nLast message: ${text.slice(0, 300)}` } };
  if (category === "spam" && !found.product && found.candidates.length === 0) return { state: idle(), replies: [], note: "spam" };

  // Which product: one named in the message, else the last one talked about (only when something is being asked about it).
  let product = found.product;
  // "এটার দাম কত" means the last product; "কি কি ব্লেন্ডার আছে" names something else, so it must not be answered with the last product.
  if (!product && found.candidates.length === 0 && ref.words.length === 0 && (category === "price" || category === "stock" || category === "order") && conv.lastProductId) product = await store.productById(conv.lastProductId);

  const wantsOrder = category === "order";
  if (product) return wantsOrder ? loadProduct(product.id, "order") : { state: idle(), replies: [productReply(product, siteUrl)], lastProductId: product.id };
  if (found.candidates.length > 0) {
    const r = offerCandidates(found.candidates.map((c) => ({ id: c.id, name: c.name, price: c.price })), wantsOrder ? "order" : "info");
    return { state: r.state, replies: r.replies };
  }
  if (found.explicit) return { state: idle(), replies: [NOT_FOUND] };
  if (category === "price" || category === "stock" || category === "order") return { state: idle(), replies: [ref.words.length > 0 ? NOT_STOCKED : ASK_PRODUCT] };

  // Not understood.
  if (unknownBefore + 1 >= 2) return { state: idle(), replies: [STUCK_REPLY], handoff: { reason: "bot_stuck", alert: `${who}\n${HANDOFF_TEXT.bot_stuck}\nLast message: ${text.slice(0, 200)}` } };
  return { state: idle({ unknown: unknownBefore + 1 }), replies: [FALLBACK] };
}

/* ------------------------------------------------------------------ the whole pass */

export async function handleMessenger(event: MessengerEvent, deps: MessengerDeps): Promise<Outcome> {
  const { store, settings, now } = deps;
  const at = now();

  let conv = await store.conversationByPsid(event.psid);
  if (!conv) conv = await store.createConversation(event.psid, at);

  const stored = await store.addMessage({ conversationId: conv.id, direction: "in", externalId: event.key, body: event.text || (event.payload ? `[${event.payload}]` : "[attachment]") }, at);
  if (!stored && deps.attempts <= 1) return { status: "ignored", note: "this message was already handled" };

  const flag = async (note: string, extra: ConversationPatch = {}): Promise<Outcome> => {
    // Nobody will answer by itself: make sure the team sees the conversation.
    await store.updateConversation(conv!.id, conv!.stateVersion, { lastInboundAt: event.at, lastMessageAt: at, needsAttention: true, ...extra });
    return { status: "ignored", note };
  };

  if (!settings.enabled || !settings.messenger) return flag("Messenger replies are switched off");
  if (conv.handoff) return flag("a person is handling this conversation");
  if (at - event.at > WINDOW_MS - WINDOW_SAFETY_MS) return flag("too long ago for Meta's 24 hour reply window");
  if ((await store.countBotMessagesSince(conv.id, at - 3_600_000)) >= settings.messagesPerHour) return flag("the bot reached its hourly message limit for this person");

  const decision = await decide(conv, event, deps);

  const patch: ConversationPatch = {
    state: decision.state,
    lastInboundAt: event.at,
    lastMessageAt: at,
    needsAttention: Boolean(decision.handoff),
  };
  if (decision.lastProductId !== undefined) patch.lastProductId = decision.lastProductId;
  if (decision.welcomed) patch.welcomedAt = at;
  if (decision.handoff) {
    patch.handoff = true;
    patch.handoffReason = decision.handoff.reason;
  }
  const version = await store.updateConversation(conv.id, conv.stateVersion, patch);
  if (version === null) {
    // Another message from the same person was handled at the same moment. Nothing was sent: try again against the new state.
    return deps.attempts < MAX_CONFLICT_ATTEMPTS ? { status: "retry", note: "another message from this person is being handled", retryAfterMs: 3_000 } : { status: "failed", note: "the conversation kept changing" };
  }

  if (decision.handoff?.alert) await deps.alert(`🙋 ${decision.handoff.alert}\nOpen Admin > Inbox.`);
  if (decision.replies.length === 0) return { status: "ignored", note: decision.note ?? "nothing to say" };

  await deps.beforeSend();
  for (const reply of decision.replies) {
    const sent = await deps.send(event.psid, reply);
    if (!sent.ok) {
      await store.updateConversation(conv.id, version, { needsAttention: true });
      return { status: sent.kind === "uncertain" ? "uncertain" : "failed", note: sent.message };
    }
    await store.addMessage({ conversationId: conv.id, direction: "out", externalId: sent.id, body: reply.text }, now());
  }
  return { status: "done" };
}

/**
 * A message the Page sent that our bot did not send, so a person typed it in the Page inbox: the bot steps back for that person.
 * No alert: the team is already on it.
 */
export async function handleEcho(event: EchoEvent, deps: Pick<MessengerDeps, "store" | "now">): Promise<Outcome> {
  if (event.byBot) return { status: "ignored", note: "sent by the bot" };
  const conv = await deps.store.conversationByPsid(event.psid);
  if (!conv) return { status: "ignored", note: "no conversation with this person" };
  if (conv.handoff) return { status: "ignored", note: "already handled by a person" };
  // Safety net: if Meta did not return our mark on the echo of a bot message, it would look like a person's reply. A person
  // does not step in within seconds of the bot's own message, so an echo that close to one of ours is taken to be ours.
  if ((await deps.store.countBotMessagesSince(conv.id, deps.now() - ECHO_GRACE_MS)) > 0) return { status: "ignored", note: "right after a bot message: taken to be the bot's own" };
  const v = await deps.store.updateConversation(conv.id, conv.stateVersion, { handoff: true, handoffReason: "human_replied", needsAttention: false, state: idle(), lastMessageAt: deps.now() });
  return v === null ? { status: "retry", note: "the conversation changed at the same moment", retryAfterMs: 3_000 } : { status: "done", note: "a person replied: the bot steps back" };
}
