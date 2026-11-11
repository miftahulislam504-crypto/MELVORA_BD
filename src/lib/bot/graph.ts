import { classifyGraph, redactSecrets, type Reply } from "../social/publishers";
import { BOT_METADATA, type BotReply, type Env, type FetchLike, type SendResult } from "./types";

/**
 * Sending to Meta: a Messenger message, and a public reply to a Facebook or Instagram comment. Plain fetch, never throws.
 * Failures are sorted the same way as in Phase 6 (src/lib/social/publishers.ts), because the same rule decides what happens next:
 *  - rate limit or server error: try again later;
 *  - bad token, missing permission, a refused text, a deleted comment, a closed 24 hour window: do not retry;
 *  - the request may have arrived but no answer came back: "uncertain", never sent again (a second copy would be spam).
 */

export interface GraphDeps {
  env?: Env;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_GRAPH_VERSION = "v26.0";
const NEVER_SENT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "ERR_INVALID_URL"]);

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

export const graphBase = (env: Env): string => `${(env.META_GRAPH_BASE || "https://graph.facebook.com").replace(/\/+$/, "")}/${env.META_GRAPH_VERSION || DEFAULT_GRAPH_VERSION}`;

/** Messenger has a few errors of its own that matter for what we do next. */
export function classifyMessenger(reply: Reply): { kind: Exclude<SendResult, { ok: true }>["kind"]; message: string; retryable: boolean; retryAfterMs?: number } {
  const error = rec(reply.body?.error);
  const code = Number(error.code);
  const sub = Number(error.error_subcode);
  const detail = `${text(error.message) || `HTTP ${reply.status}`} (code ${Number.isFinite(code) ? code : "?"}${Number.isFinite(sub) ? `/${sub}` : ""})`;
  if (sub === 2018278) return { kind: "window_closed", message: `More than 24 hours since the person last wrote, so Meta does not allow a reply: ${detail}`, retryable: false };
  if (code === 551 || sub === 1545041 || sub === 2018001) return { kind: "unavailable", message: `This person cannot be messaged right now: ${detail}`, retryable: false };
  if (sub === 2018028 || sub === 2018108) return { kind: "auth", message: `Meta does not let this app message that person yet (the app is in Development mode, or pages_messaging is not approved): ${detail}`, retryable: false };
  const failure = classifyGraph(reply);
  return { kind: failure.kind, message: failure.message, retryable: failure.retryable, retryAfterMs: failure.retryAfterMs };
}

async function post(url: string, body: unknown, env: Env, fetchImpl: FetchLike, timeoutMs: number): Promise<{ reply: Reply } | { failure: Exclude<SendResult, { ok: true }> }> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.META_PAGE_ACCESS_TOKEN}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const e = error as { cause?: { code?: string }; code?: string; name?: string } | null;
    const code = e?.cause?.code ?? e?.code;
    if (code && NEVER_SENT.has(code)) return { failure: { ok: false, kind: "network", message: `could not connect (${code})`, retryable: true } };
    const timedOut = e?.name === "TimeoutError" || e?.name === "AbortError";
    // The request may have reached Meta. Sending it again could send the same message twice.
    return { failure: { ok: false, kind: "uncertain", message: timedOut ? "no answer in time; the message may or may not have gone out" : "the connection broke; the message may or may not have gone out", retryable: false } };
  }
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const retryAfter = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
  return { reply: { status: response.status, body: json && typeof json === "object" ? json : null, retryAfterHeader: Number.isFinite(retryAfter) ? retryAfter * 1000 : null } };
}

const clean = (message: string, env: Env): string => redactSecrets(message, env);

/** Messenger Send API. Only for answering a person who wrote to us in the last 24 hours (messaging_type RESPONSE). */
export async function sendMessengerMessage(psid: string, reply: BotReply, deps: GraphDeps = {}): Promise<SendResult> {
  const env = deps.env ?? (process.env as Env);
  if (!env.META_PAGE_ACCESS_TOKEN) return { ok: false, kind: "not_configured", message: "missing: META_PAGE_ACCESS_TOKEN", retryable: false };
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((url, init) => fetch(url, init));
  const message: Record<string, unknown> = { text: reply.text.slice(0, 1900), metadata: BOT_METADATA };
  if (reply.quickReplies?.length) {
    message.quick_replies = reply.quickReplies.slice(0, 13).map((q) => ({ content_type: "text", title: q.title.slice(0, 20), payload: q.payload.slice(0, 500) }));
  }
  const result = await post(`${graphBase(env)}/me/messages`, { recipient: { id: psid }, messaging_type: "RESPONSE", message }, env, fetchImpl, deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  if ("failure" in result) return { ...result.failure, message: clean(result.failure.message, env) };
  const { reply: r } = result;
  if (r.status < 200 || r.status >= 300 || r.body?.error) {
    const failure = classifyMessenger(r);
    return { ok: false, kind: failure.kind, message: clean(failure.message, env), retryable: failure.retryable, retryAfterMs: failure.retryAfterMs };
  }
  const id = text(r.body?.message_id);
  if (!id) return { ok: false, kind: "uncertain", message: "Meta answered without a message id", retryable: false };
  return { ok: true, id };
}

/** A public reply under a comment, on Facebook (/{comment}/comments) or Instagram (/{comment}/replies). */
export async function replyToComment(platform: "facebook" | "instagram", commentId: string, message: string, deps: GraphDeps = {}): Promise<SendResult> {
  const env = deps.env ?? (process.env as Env);
  if (!env.META_PAGE_ACCESS_TOKEN) return { ok: false, kind: "not_configured", message: "missing: META_PAGE_ACCESS_TOKEN", retryable: false };
  if (!/^[A-Za-z0-9_.-]{3,120}$/.test(commentId)) return { ok: false, kind: "rejected", message: "the comment id looks wrong", retryable: false };
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((url, init) => fetch(url, init));
  const path = platform === "facebook" ? "comments" : "replies";
  const result = await post(`${graphBase(env)}/${commentId}/${path}`, { message: message.slice(0, 1900) }, env, fetchImpl, deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  if ("failure" in result) return { ...result.failure, message: clean(result.failure.message, env) };
  const { reply: r } = result;
  if (r.status < 200 || r.status >= 300 || r.body?.error) {
    const failure = classifyGraph(r);
    // A server error may still have posted the reply.
    const uncertain = failure.kind === "server";
    return { ok: false, kind: uncertain ? "uncertain" : failure.kind, message: clean(failure.message, env), retryable: uncertain ? false : failure.retryable, retryAfterMs: failure.retryAfterMs };
  }
  const id = text(r.body?.id);
  if (!id) return { ok: false, kind: "uncertain", message: "Meta answered without a reply id", retryable: false };
  return { ok: true, id };
}
