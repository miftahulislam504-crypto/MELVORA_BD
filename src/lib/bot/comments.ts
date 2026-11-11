import type { AiResult, AiTask } from "../ai/router";
import { COMMENT_CATEGORIES, REPLY_VARIANTS, classifyByKeywords, classifyTask, replyTask, type ClassifyInput, type CommentCategory, type ReplyInput } from "../ai/tasks";
import type { BotSettings } from "./config";
import { hasLetters } from "./text";
import type { BotStore, CommentEvent, CommentRecord, ProductFacts, SendResult } from "./types";

/**
 * What the bot does with one comment on our posts:
 *  1. skip it when the bot is off, the comment is old, or it is a reply inside a thread (a person is talking to a person);
 *  2. sort it: price, stock, order, complaint, spam, other (AI first, keyword rules when no AI answers);
 *  3. answer price, stock, order and complaint comments in Bengali. Prices and stock come from the database, never from the AI,
 *     and the reply is checked (src/lib/ai/validate.ts) before it is posted. Spam and "other" get no reply.
 *  4. keep to the limits (per hour, per day, per person) and vary the wording, so the page does not look like a bot to Meta.
 * Everything is written down in bot_comments, so Admin > Inbox shows what was asked and what was answered.
 */

export type RunAi = <I, V = string>(task: AiTask<I>, input: I) => Promise<AiResult<V>>;

export interface CommentDeps {
  store: BotStore;
  settings: BotSettings;
  siteUrl: string;
  now: () => number;
  ai: RunAi;
  /** Posts the reply. Called after `beforeSend`. */
  send: (platform: "facebook" | "instagram", commentId: string, message: string) => Promise<SendResult>;
  /** Marks the event as "reply going out" so a crash right after is never answered twice. */
  beforeSend: () => Promise<void>;
  alert: (text: string) => Promise<void>;
  /** How many times this event has been picked up (the first time is 1). */
  attempts: number;
}

export type Outcome =
  | { status: "done" | "ignored" | "failed" | "uncertain"; note?: string }
  | { status: "retry"; note: string; retryAfterMs: number };

export const COMMENT_MAX_AGE_MS = 24 * 3_600_000;
export const MAX_ATTEMPTS = 3;
/** One person gets at most this many public replies from the bot a day. */
export const REPLIES_PER_PERSON_PER_DAY = 2;

const SPAM_PATTERN = /https?:\/\/|www\.|\.(com|net|xyz|ru|top|click)\b|t\.me\/|wa\.me\/|whatsapp|telegram|sub4sub|follow (me|back)|promo code|earn \$|টাকা ইনকাম|ইনকাম করুন/i;

const platformOf = (e: CommentEvent): "facebook" | "instagram" => (e.source === "fb_comment" ? "facebook" : "instagram");

const isPlaceholderSite = (url: string): boolean => !url || /localhost|127\.0\.0\.1|example\.|^https?:\/\/$/i.test(url);

export function productLink(siteUrl: string, slug: string, platform: "facebook" | "instagram"): string | null {
  if (isPlaceholderSite(siteUrl)) return null;
  const base = siteUrl.replace(/\/+$/, "");
  // Instagram does not make links in comments clickable; a plain address reads better there.
  return platform === "facebook" ? `${base}/product/${slug}?utm_source=facebook&utm_medium=comment` : `${base.replace(/^https?:\/\//, "")}/product/${slug}`;
}

/** The first wording that was not used in a recent reply, so two comments in a row never get the same text. */
export function chooseVariant(input: Omit<ReplyInput, "variant" | "avoid">, recent: string[]): number {
  const used = new Set(recent.map((r) => r.trim()));
  for (let v = 0; v < REPLY_VARIANTS; v++) {
    const text = replyTask.template({ ...input, variant: v });
    // A reply may carry a link on a new line, so compare the first line too.
    if (![...used].some((u) => u === text || u.split("\n")[0] === text)) return v;
  }
  return recent.length % REPLY_VARIANTS;
}

const facts = (p: ProductFacts | null) => (p ? { name: p.name, price: p.price, inStock: p.inStock } : null);

export async function handleComment(event: CommentEvent, deps: CommentDeps): Promise<Outcome> {
  const { store, settings, now } = deps;
  const platform = platformOf(event);
  const at = now();

  if (!settings.enabled || !settings.comments) return { status: "ignored", note: "comment replies are switched off" };
  if (at - event.at > COMMENT_MAX_AGE_MS) return { status: "ignored", note: "the comment is more than a day old" };

  const post = event.postId ? await store.postByExternalId(platform, event.postId) : null;
  const product = post?.productId ? await store.productById(post.productId) : null;
  const record: CommentRecord = {
    platform,
    commentId: event.commentId,
    postExternalId: event.postId,
    socialPostId: post?.socialPostId ?? null,
    productId: product?.id ?? null,
    authorId: event.authorId,
    authorName: event.authorName,
    body: event.text,
    category: null,
    state: "received",
    replyText: null,
    replyId: null,
    aiSource: null,
    error: null,
    errorKind: null,
  };
  // A retry of the same event finds its own record; a different event for the same comment is a duplicate.
  const first = await store.insertComment(record, at);
  if (!first && deps.attempts <= 1) return { status: "ignored", note: "this comment was already handled" };

  const finish = async (patch: Partial<CommentRecord>, outcome: Outcome): Promise<Outcome> => {
    await store.updateComment(event.commentId, patch, now());
    return outcome;
  };

  if (event.parentId) return finish({ category: "other", state: "ignored", error: "a reply inside a comment thread: left to a person" }, { status: "ignored", note: "reply in a thread" });
  if (!hasLetters(event.text)) return finish({ category: "other", state: "ignored" }, { status: "ignored", note: "no words (emoji, tag or picture only)" });
  if (SPAM_PATTERN.test(event.text)) return finish({ category: "spam", state: "ignored" }, { status: "ignored", note: "spam" });

  // 2. sort it
  const sorted = await deps.ai<ClassifyInput, { category?: string }>(classifyTask, { text: event.text });
  const raw = sorted.value?.category;
  const category: CommentCategory = (COMMENT_CATEGORIES as readonly string[]).includes(raw ?? "") ? (raw as CommentCategory) : classifyByKeywords(event.text);

  if (category === "spam") return finish({ category, state: "ignored" }, { status: "ignored", note: "spam" });
  if (category === "other") return finish({ category, state: "ignored" }, { status: "ignored", note: "nothing to answer" });

  // 3. the complaint always reaches a person, whether or not a reply goes out
  const complaint = category === "complaint";
  const alertComplaint = async () => {
    await deps.alert(`⚠️ Complaint on ${platform}\n${event.authorName ? `${event.authorName}: ` : ""}${event.text.slice(0, 300)}\nOpen Admin > Inbox.`);
  };

  // 4. limits
  const hour = await store.countCommentRepliesSince(at - 3_600_000);
  const day = await store.countCommentRepliesSince(at - 24 * 3_600_000);
  const person = event.authorId ? await store.countRepliesToAuthorSince(platform, event.authorId, at - 24 * 3_600_000) : 0;
  const blocked = hour >= settings.commentsPerHour ? "the hourly reply limit is reached" : day >= settings.commentsPerDay ? "the daily reply limit is reached" : person >= REPLIES_PER_PERSON_PER_DAY ? "this person already got replies today" : null;
  if (blocked) {
    if (complaint) await alertComplaint();
    return finish({ category, state: "needs_you", error: blocked }, { status: "ignored", note: blocked });
  }

  // 5. the reply
  const recent = await store.recentReplyTexts(5);
  const base = { category, comment: event.text, product: facts(product) } as Omit<ReplyInput, "variant" | "avoid">;
  const variant = chooseVariant(base, recent);
  const written = await deps.ai<ReplyInput>(replyTask, { ...base, variant, avoid: recent.slice(0, 3) });
  if (!written.ok || !written.text) {
    if (complaint) await alertComplaint();
    return finish({ category, state: "needs_you", error: written.error ?? "no reply passed the checks" }, { status: "failed", note: "no reply passed the checks" });
  }
  let text = written.text.trim();
  let source = written.source === "provider" ? (written.provider ?? "provider") : "template";
  if (recent.some((r) => r.split("\n")[0].trim() === text)) {
    // The AI repeated a recent reply: use the template wording chosen above instead.
    text = replyTask.template({ ...base, variant });
    source = "template";
  }
  const link = product && category !== "complaint" ? productLink(deps.siteUrl, product.slug, platform) : null;
  const message = link ? `${text}\n${link}` : text;

  // 6. send
  await store.updateComment(event.commentId, { category, replyText: message, aiSource: source }, now());
  await deps.beforeSend();
  const sent = await deps.send(platform, event.commentId, message);
  if (sent.ok) {
    await store.updateComment(event.commentId, { state: "replied", replyId: sent.id, error: null, errorKind: null }, now());
    if (complaint) await alertComplaint();
    return { status: "done" };
  }

  if (sent.kind === "uncertain") {
    await store.updateComment(event.commentId, { state: "needs_you", error: sent.message, errorKind: sent.kind }, now());
    if (complaint) await alertComplaint();
    return { status: "uncertain", note: sent.message };
  }
  if (sent.retryable && deps.attempts < MAX_ATTEMPTS) {
    return { status: "retry", note: sent.message, retryAfterMs: Math.max(sent.retryAfterMs ?? 0, 60_000 * deps.attempts) };
  }
  await store.updateComment(event.commentId, { state: "failed", error: sent.message, errorKind: sent.kind }, now());
  if (complaint) await alertComplaint();
  if ((sent.kind === "auth" || sent.kind === "not_configured") && (await store.countCommentFailuresSince(sent.kind, at - 3_600_000)) <= 1) {
    await deps.alert(`⚠️ The bot could not reply on ${platform}: ${sent.message}\nCheck META_PAGE_ACCESS_TOKEN and the page permissions (pages_manage_engagement).`);
  }
  return { status: "failed", note: sent.message };
}
