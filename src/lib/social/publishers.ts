import { PLATFORM_ENV, type Env, type FetchLike, type Platform, type PublishErrorKind, type PublishInput, type PublishResult } from "./types";

/**
 * Posting a picture with a caption to Telegram (Bot API), a Facebook Page and an Instagram professional account (Graph API).
 * Plain fetch, no packages. Every function returns a result and never throws.
 *
 * The important part is the way failures are sorted, because it decides whether the job tries again:
 *  - a rate limit or a server error: try again later;
 *  - a bad or expired token, missing permission, a rejected picture or caption: do not retry, tell the owner;
 *  - the request may have reached the platform but no answer came back (timeout, connection cut): "uncertain". Posting again
 *    could post twice, so the job stops and a person checks the page.
 */

export interface PublishDeps {
  env?: Env;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  /** Time limit for one request. */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_GRAPH_VERSION = "v26.0";

class Failure extends Error {
  constructor(
    message: string,
    public kind: PublishErrorKind,
    public retryable: boolean,
    public retryAfterMs?: number,
  ) {
    super(message);
  }
}

export function missingEnv(platform: Platform, env: Env): string[] {
  return PLATFORM_ENV[platform].filter((name) => !env[name]);
}

const secretsIn = (env: Env) => ["TELEGRAM_BOT_TOKEN", "META_PAGE_ACCESS_TOKEN", "META_APP_SECRET"].map((n) => env[n]).filter((s): s is string => Boolean(s) && (s as string).length >= 6);

/** Keep tokens out of logs, the database and the admin screen. */
export function redactSecrets(text: string, env: Env): string {
  let out = text;
  for (const secret of secretsIn(env)) out = out.split(secret).join("***");
  return out.replace(/\s+/g, " ").trim().slice(0, 300);
}

const NEVER_SENT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "ERR_INVALID_URL"]);

function errorCode(error: unknown): string | undefined {
  const e = error as { cause?: { code?: string }; code?: string } | null;
  return e?.cause?.code ?? e?.code;
}

const isTimeout = (error: unknown) => error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

export interface Reply {
  status: number;
  body: Record<string, unknown> | null;
  retryAfterHeader: number | null;
}

/**
 * One request. A thrown network problem becomes a Failure. `mutating` says whether the request changes something on the
 * platform: if it does and we cannot be sure it never arrived, the failure is "uncertain" and not retried.
 */
async function call(url: string, init: RequestInit, deps: Required<Pick<PublishDeps, "fetchImpl" | "timeoutMs">>, mutating: boolean): Promise<Reply> {
  let response: Response;
  try {
    response = await deps.fetchImpl(url, { ...init, signal: AbortSignal.timeout(deps.timeoutMs) });
  } catch (error) {
    const code = errorCode(error);
    if (code && NEVER_SENT.has(code)) throw new Failure(`could not connect (${code})`, "network", true);
    if (mutating) throw new Failure(isTimeout(error) ? "no answer in time; the post may or may not have gone out" : "the connection broke; the post may or may not have gone out", "uncertain", false);
    throw new Failure(isTimeout(error) ? "no answer in time" : "network problem", isTimeout(error) ? "timeout" : "network", true);
  }
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const retryAfter = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
  return { status: response.status, body: body && typeof body === "object" ? body : null, retryAfterHeader: Number.isFinite(retryAfter) ? retryAfter * 1000 : null };
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

/* ------------------------------------------------------------------ Telegram */

export function classifyTelegram(reply: Reply): Failure {
  const description = text(reply.body?.description) || `HTTP ${reply.status}`;
  const retryAfter = Number(rec(reply.body?.parameters).retry_after);
  if (reply.status === 429) return new Failure(`Telegram rate limit: ${description}`, "rate_limit", true, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : (reply.retryAfterHeader ?? undefined));
  if (reply.status === 401 || reply.status === 404) return new Failure(`Telegram does not accept the bot token: ${description}`, "auth", false);
  if (reply.status === 403) return new Failure(`Telegram says the bot may not post there (is it an admin of the channel?): ${description}`, "auth", false);
  if (reply.status >= 500) return new Failure(`Telegram server error: ${description}`, "server", true);
  return new Failure(`Telegram refused the post: ${description}`, "rejected", false);
}

function telegramUrl(chatId: string, messageId: number, username: string): string | null {
  if (chatId.startsWith("@")) return `https://t.me/${chatId.slice(1)}/${messageId}`;
  if (username) return `https://t.me/${username}/${messageId}`;
  const m = chatId.match(/^-100(\d+)$/);
  return m ? `https://t.me/c/${m[1]}/${messageId}` : null;
}

async function postTelegram(input: PublishInput, env: Env, deps: Required<Pick<PublishDeps, "fetchImpl" | "timeoutMs">>): Promise<PublishResult> {
  const token = env.TELEGRAM_BOT_TOKEN as string;
  const chatId = env.TELEGRAM_CHANNEL_ID as string;
  const url = `${env.TELEGRAM_API_BASE || "https://api.telegram.org"}/bot${token}/sendPhoto`;
  let init: RequestInit;
  if (input.imageBytes) {
    // Uploading the bytes is more reliable than asking Telegram to fetch an address.
    const form = new FormData();
    form.set("chat_id", chatId);
    form.set("caption", input.caption);
    form.set("photo", new Blob([input.imageBytes as BlobPart], { type: "image/jpeg" }), "post.jpg");
    init = { method: "POST", body: form };
  } else {
    init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, photo: input.imageUrl, caption: input.caption }) };
  }
  const reply = await call(url, init, deps, true);
  if (reply.status !== 200 || reply.body?.ok !== true) throw classifyTelegram(reply);
  const result = rec(reply.body.result);
  const messageId = Number(result.message_id);
  if (!Number.isFinite(messageId)) throw new Failure("Telegram answered without a message id", "uncertain", false);
  return { ok: true, externalId: String(messageId), url: telegramUrl(chatId, messageId, text(rec(result.chat).username)) };
}

/* --------------------------------------------------------------------- Meta */

/** Facebook and Instagram errors. The codes are Meta's documented ones; anything unknown is treated as a refusal (no retry). */
export function classifyGraph(reply: Reply): Failure {
  const error = rec(reply.body?.error);
  const code = Number(error.code);
  const sub = Number(error.error_subcode);
  const trace = text(error.fbtrace_id);
  const detail = `${text(error.message) || `HTTP ${reply.status}`} (code ${Number.isFinite(code) ? code : "?"}${Number.isFinite(sub) ? `/${sub}` : ""}${trace ? `, trace ${trace}` : ""})`;

  if (reply.status === 429 || [4, 17, 32, 613].includes(code) || (code >= 80000 && code <= 80014)) return new Failure(`Meta rate limit: ${detail}`, "rate_limit", true, reply.retryAfterHeader ?? undefined);
  if (code === 190 || code === 102 || code === 10 || (code >= 200 && code <= 299)) return new Failure(`Meta does not accept the access token or permission (renew the token): ${detail}`, "auth", false);
  if (code === 368) return new Failure(`Meta blocked posting for now: ${detail}`, "rejected", false);
  if (sub === 2207052 || code === 9004) return new Failure(`Instagram could not fetch the picture: ${detail}`, "network", true);
  if (code === 1 || code === 2 || reply.status >= 500) return new Failure(`Meta server error: ${detail}`, "server", true);
  return new Failure(`Meta refused the post: ${detail}`, "rejected", false);
}

function graphBase(env: Env): string {
  return `${(env.META_GRAPH_BASE || "https://graph.facebook.com").replace(/\/+$/, "")}/${env.META_GRAPH_VERSION || DEFAULT_GRAPH_VERSION}`;
}

const graphHeaders = (env: Env) => ({ "Content-Type": "application/json", Authorization: `Bearer ${env.META_PAGE_ACCESS_TOKEN}` });

async function postFacebook(input: PublishInput, env: Env, deps: Required<Pick<PublishDeps, "fetchImpl" | "timeoutMs">>): Promise<PublishResult> {
  const reply = await call(`${graphBase(env)}/${env.META_PAGE_ID}/photos`, { method: "POST", headers: graphHeaders(env), body: JSON.stringify({ url: input.imageUrl, caption: input.caption, published: true }) }, deps, true);
  if (reply.status < 200 || reply.status >= 300 || reply.body?.error) throw classifyGraph(reply);
  const id = text(reply.body?.post_id) || text(reply.body?.id);
  if (!id) throw new Failure("Facebook answered without a post id", "uncertain", false);
  return { ok: true, externalId: id, url: `https://www.facebook.com/${id}` };
}

const POLL_ATTEMPTS = 6;
const POLL_WAIT_MS = 2000;

async function postInstagram(input: PublishInput, env: Env, deps: Required<Pick<PublishDeps, "fetchImpl" | "timeoutMs">>, sleep: (ms: number) => Promise<void>): Promise<PublishResult> {
  const base = graphBase(env);
  const igId = env.META_IG_USER_ID as string;

  // 1. A container: Instagram fetches the picture from our address. Nothing is visible yet, so a failure here is safe to retry.
  const created = await call(`${base}/${igId}/media`, { method: "POST", headers: graphHeaders(env), body: JSON.stringify({ image_url: input.imageUrl, caption: input.caption }) }, deps, false);
  if (created.status < 200 || created.status >= 300 || created.body?.error) throw classifyGraph(created);
  const containerId = text(created.body?.id);
  if (!containerId) throw new Failure("Instagram answered without a container id", "bad_response", true);

  // 2. Wait until Instagram has the picture.
  let finished = false;
  for (let i = 0; i < POLL_ATTEMPTS && !finished; i++) {
    if (i > 0) await sleep(POLL_WAIT_MS);
    let state: Reply | null = null;
    try {
      state = await call(`${base}/${containerId}?fields=status_code,status`, { method: "GET", headers: graphHeaders(env) }, deps, false);
    } catch {
      continue; // a read that failed: ask again
    }
    if (state.status >= 400 || state.body?.error) {
      const failure = classifyGraph(state);
      if (!failure.retryable) throw failure;
      continue;
    }
    const code = text(state.body?.status_code);
    if (code === "FINISHED") finished = true;
    else if (code === "ERROR" || code === "EXPIRED") throw new Failure(`Instagram could not process the picture: ${text(state.body?.status) || code}`, "rejected", false);
  }
  if (!finished) throw new Failure("Instagram was still fetching the picture; try again later", "timeout", true);

  // 3. Publish. From here a lost answer is "uncertain".
  const published = await call(`${base}/${igId}/media_publish`, { method: "POST", headers: graphHeaders(env), body: JSON.stringify({ creation_id: containerId }) }, deps, true);
  if (published.status < 200 || published.status >= 300 || published.body?.error) {
    const failure = classifyGraph(published);
    // A server error here may still have published it.
    throw failure.kind === "server" ? new Failure(failure.message, "uncertain", false) : failure;
  }
  const mediaId = text(published.body?.id);
  if (!mediaId) throw new Failure("Instagram answered without a post id", "uncertain", false);

  // Nice to have: the link to the post. Never fails the post.
  let url: string | null = null;
  try {
    const link = await call(`${base}/${mediaId}?fields=permalink`, { method: "GET", headers: graphHeaders(env) }, deps, false);
    url = text(link.body?.permalink) || null;
  } catch {
    /* the post is live; the link is optional */
  }
  return { ok: true, externalId: mediaId, url };
}

/* ----------------------------------------------------------------- dispatcher */

/** Post to one platform. Never throws. */
export async function publishTo(platform: Platform, input: PublishInput, deps: PublishDeps = {}): Promise<PublishResult> {
  const env = deps.env ?? (process.env as Env);
  const missing = missingEnv(platform, env);
  if (missing.length > 0) return { ok: false, kind: "not_configured", message: `missing: ${missing.join(", ")}`, retryable: false };
  const d = { fetchImpl: deps.fetchImpl ?? ((url: string, init?: RequestInit) => fetch(url, init)), timeoutMs: deps.timeoutMs ?? DEFAULT_TIMEOUT_MS };
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  try {
    if (platform === "telegram") return await postTelegram(input, env, d);
    if (platform === "facebook") return await postFacebook(input, env, d);
    return await postInstagram(input, env, d, sleep);
  } catch (error) {
    if (error instanceof Failure) return { ok: false, kind: error.kind, message: redactSecrets(error.message, env), retryable: error.retryable, retryAfterMs: error.retryAfterMs };
    return { ok: false, kind: "uncertain", message: redactSecrets(error instanceof Error ? error.message : "unknown error", env), retryable: false };
  }
}
