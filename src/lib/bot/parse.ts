import { BOT_METADATA, type BotEvent } from "./types";

/**
 * Turns the body of a Meta webhook call into a list of simple events. Never throws: a piece that is not understood is
 * counted and skipped, so one odd entry cannot make Meta see an error and resend the whole delivery.
 *
 * Handled:
 *  - Messenger (object "page", entry.messaging): text messages, quick-reply and button taps, picture/sticker messages,
 *    and "echoes" of messages the Page sent (ours carry BOT_METADATA, anything else was typed by a person in the Page inbox)
 *  - Facebook Page comments (object "page", entry.changes, field "feed", item "comment", verb "add")
 *  - Instagram comments (object "instagram", entry.changes, field "comments")
 * Comments written by the Page or the Instagram account itself are skipped (our own replies come back as events too).
 */

export interface ParseResult {
  events: BotEvent[];
  /** Entries that were understood but need no action (our own messages, edits, reactions, likes, delivery receipts). */
  skipped: number;
}

const MAX_TEXT = 1000;

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, max = 200): string => (typeof v === "string" ? v.slice(0, max) : typeof v === "number" && Number.isFinite(v) ? String(v) : "");

/** Meta sends seconds for comments and milliseconds for messages. Anything unreadable becomes `fallback`. */
function toMs(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return n < 10_000_000_000 ? n * 1000 : n;
}

const cleanText = (value: unknown): string =>
  typeof value === "string"
    ? value
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, MAX_TEXT)
    : "";

export function parseWebhook(body: unknown, options: { selfIds?: string[]; now?: number } = {}): ParseResult {
  const now = options.now ?? Date.now();
  const root = obj(body);
  const events: BotEvent[] = [];
  let skipped = 0;
  if (root.object !== "page" && root.object !== "instagram") return { events, skipped };

  for (const entryValue of arr(root.entry)) {
    const entry = obj(entryValue);
    const entryId = str(entry.id);
    const self = new Set([entryId, ...(options.selfIds ?? [])].filter(Boolean));

    if (root.object === "page") {
      for (const itemValue of arr(entry.messaging)) {
        const item = obj(itemValue);
        const at = toMs(item.timestamp, now);
        const senderId = str(obj(item.sender).id);
        const recipientId = str(obj(item.recipient).id);
        const message = obj(item.message);
        const postback = obj(item.postback);

        if (message.mid !== undefined && message.is_echo === true) {
          // Sent by the Page. The person it was sent to is the recipient.
          if (message.metadata === BOT_METADATA) {
            skipped++;
            continue;
          }
          const mid = str(message.mid, 120);
          if (!mid || !recipientId) skipped++;
          else events.push({ source: "echo", key: `e:${mid}`, psid: recipientId, byBot: false, at });
          continue;
        }

        if (!senderId || self.has(senderId)) {
          skipped++;
          continue;
        }

        if (message.mid !== undefined) {
          const mid = str(message.mid, 120);
          const quick = obj(message.quick_reply);
          const text = cleanText(message.text);
          const payload = str(quick.payload, 200) || null;
          const attachment = arr(message.attachments).length > 0;
          if (!mid || (!text && !payload && !attachment)) {
            skipped++;
            continue;
          }
          events.push({ source: "messenger", key: `m:${mid}`, psid: senderId, text, payload, attachment: attachment && !text, at });
        } else if (postback.payload !== undefined) {
          const payload = str(postback.payload, 200);
          if (!payload) {
            skipped++;
            continue;
          }
          const key = str(postback.mid, 120) ? `m:${str(postback.mid, 120)}` : `pb:${senderId}:${item.timestamp ?? now}:${payload}`;
          events.push({ source: "messenger", key, psid: senderId, text: cleanText(postback.title), payload, attachment: false, at });
        } else {
          skipped++; // delivery and read receipts, reactions, ...
        }
      }

      for (const changeValue of arr(entry.changes)) {
        const change = obj(changeValue);
        const value = obj(change.value);
        if (change.field !== "feed" || value.item !== "comment" || value.verb !== "add") {
          skipped++;
          continue;
        }
        const commentId = str(value.comment_id, 120);
        const from = obj(value.from);
        const authorId = str(from.id) || null;
        const text = cleanText(value.message);
        if (!commentId || (authorId && self.has(authorId))) {
          skipped++;
          continue;
        }
        const postId = str(value.post_id, 120) || null;
        const parentId = str(value.parent_id, 120) || null;
        events.push({
          source: "fb_comment",
          key: `c:${commentId}`,
          commentId,
          postId,
          // A comment directly on the post has the post as its parent; only a real reply to another comment counts as a reply.
          parentId: parentId && parentId !== postId ? parentId : null,
          authorId,
          authorName: str(from.name, 120) || null,
          text,
          at: toMs(value.created_time, now),
        });
      }
    } else {
      for (const changeValue of arr(entry.changes)) {
        const change = obj(changeValue);
        const value = obj(change.value);
        if (change.field !== "comments") {
          skipped++;
          continue;
        }
        const commentId = str(value.id, 120);
        const from = obj(value.from);
        const authorId = str(from.id) || null;
        if (!commentId || (authorId && self.has(authorId))) {
          skipped++;
          continue;
        }
        events.push({
          source: "ig_comment",
          key: `ic:${commentId}`,
          commentId,
          postId: str(obj(value.media).id, 120) || null,
          parentId: str(value.parent_id, 120) || null,
          authorId,
          authorName: str(from.username, 120) || null,
          text: cleanText(value.text),
          at: toMs(value.timestamp, now),
        });
      }
    }
  }
  return { events, skipped };
}
