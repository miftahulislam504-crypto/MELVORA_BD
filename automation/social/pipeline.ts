import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defaultAiConfig } from "../../src/lib/ai/config";
import { runAi, type AiResult } from "../../src/lib/ai/router";
import { supabaseDeps } from "../../src/lib/ai/store";
import { captionTask, type CaptionInput } from "../../src/lib/ai/tasks";
import { formatPrice, stripTags } from "../../src/lib/format";
import { composePost, isPlaceholderSite, productLink } from "../../src/lib/social/compose";
import type { SocialConfig } from "../../src/lib/social/config";
import { platformReadiness } from "../../src/lib/social/config";
import { hashtagsFor } from "../../src/lib/social/hashtags";
import { publishTo } from "../../src/lib/social/publishers";
import { candidateDiscount, rankCandidates } from "../../src/lib/social/select";
import { dhakaDate, dhakaDayStart, dhakaMonth } from "../../src/lib/social/time";
import { PLATFORMS, PLATFORM_LABEL, type Candidate, type CreativeSize, type Env, type FetchLike, type Platform, type PublishResult } from "../../src/lib/social/types";
import type { Db } from "../lib/supabase";
import { renderCreative, type CreativeInput } from "./creative";
import * as store from "./db";
import { downloadPhoto } from "./photo";

/**
 * One run of the posting job:
 *  1. clean up: posts a stopped job left "queued" are marked for a person to check;
 *  2. try failed posts again (if the product is still in stock at the same price);
 *  3. if today's limit is not reached, choose a product, write the caption, draw the pictures, save, and post to each platform;
 *  4. tell the owner on Telegram about posts that failed for good.
 * Nothing here throws for an expected problem: it is written in the report instead.
 */

export interface RunOptions {
  mode: "post" | "dry-run";
  /** Product code or address name for a manual test post. Skips the daily limit and the repeat gap. */
  productRef?: string;
}

export interface PostReport {
  platform: Platform;
  outcome: "posted" | "failed" | "skipped" | "retry-later";
  detail: string;
  url?: string | null;
}

export interface RunReport {
  mode: RunOptions["mode"];
  /** Why nothing new was posted (switched off, limit reached, nothing to post...). */
  stopped?: string;
  product?: { name: string; code: string | null; price: number };
  caption?: { text: string; source: string };
  posts: PostReport[];
  retried: PostReport[];
  notes: string[];
}

export interface PipelineDeps {
  db: Db;
  env: Env;
  siteUrl: string;
  config: SocialConfig;
  now?: () => number;
  random?: () => number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  render?: (input: CreativeInput) => Promise<Buffer>;
  /** Save a picture where the platforms can fetch it, and return that public address. */
  upload?: (path: string, data: Buffer) => Promise<string>;
  caption?: (input: CaptionInput) => Promise<AiResult>;
  notify?: (text: string) => Promise<boolean>;
  publish?: typeof publishTo;
  /** Dry run: pictures and captions are written here. */
  outDir?: string;
  log?: (line: string) => void;
}

const STUCK_AFTER_MS = 30 * 60_000;
const MAX_RETRIES_PER_RUN = 5;
const MAX_CANDIDATES_TRIED = 5;

const short = (text: string, n = 160) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

/** Save to the Supabase Storage bucket "social-creatives" and return the public address. */
export function storageUploader(db: Db): (path: string, data: Buffer) => Promise<string> {
  return async (path, data) => {
    const bucket = db.storage.from("social-creatives");
    const { error } = await bucket.upload(path, data, { contentType: "image/jpeg", upsert: false, cacheControl: "31536000" });
    if (error) throw new Error(`saving the picture failed: ${error.message}`);
    return bucket.getPublicUrl(path).data.publicUrl;
  };
}

export async function runSocial(options: RunOptions, deps: PipelineDeps): Promise<RunReport> {
  const { db, env, config } = deps;
  const now = deps.now ?? Date.now;
  const log = deps.log ?? (() => {});
  const dry = options.mode === "dry-run";
  const report: RunReport = { mode: options.mode, posts: [], retried: [], notes: [] };
  const showDiscount = env.SOCIAL_SHOW_DISCOUNT ? !["0", "false", "no", "off"].includes(env.SOCIAL_SHOW_DISCOUNT.toLowerCase()) : config.showDiscount;

  const settings = await store.loadSettings(db);
  if (!dry && !settings.enabled) {
    report.stopped = "Posting is switched off (Admin > Social). Nothing was posted.";
    return report;
  }

  // Which platforms are on AND have their keys. A dry run needs no keys and shows every platform that is on (or all, if none is).
  const ready = platformReadiness(env);
  const platforms: Platform[] = [];
  if (dry) {
    const on = PLATFORMS.filter((p) => settings.platforms[p]);
    platforms.push(...(on.length > 0 ? on : PLATFORMS));
  } else {
    for (const p of PLATFORMS) {
      if (!settings.platforms[p]) continue;
      const r = ready.find((x) => x.platform === p)!;
      if (r.ready) platforms.push(p);
      else report.notes.push(`${PLATFORM_LABEL[p]} is on but these secrets are missing: ${r.missing.join(", ")}. Skipped.`);
    }
    if (platforms.length === 0) {
      report.stopped = "No platform is switched on with all its secrets set.";
      return report;
    }
  }
  if (!dry && isPlaceholderSite(deps.siteUrl)) {
    report.stopped = "NEXT_PUBLIC_SITE_URL is not set to your real site address, so the links in the posts would be wrong. Nothing was posted.";
    return report;
  }

  if (!dry) {
    await cleanStuck(deps, report);
    await retryFailed(deps, platforms, report);
  }

  // A new post.
  const ref = options.productRef?.trim();
  if (!ref && !dry) {
    const used = await store.countSince(db, platforms, new Date(dayStart(now())).toISOString());
    if (used >= settings.perDay) {
      report.stopped = `Today's limit is reached (${used} of ${settings.perDay} posts).`;
      await alertFailures(deps, report);
      return report;
    }
  }

  let candidates: Candidate[];
  if (ref) {
    try {
      const one = await store.findProductByRef(db, ref);
      if (!one) {
        report.stopped = `No product with the code or address name "${ref}".`;
        return report;
      }
      candidates = [one];
    } catch (error) {
      report.stopped = error instanceof Error ? error.message : "could not find the product";
      return report;
    }
  } else {
    const all = await store.loadCandidates(db, settings.cooldownDays, config.newProductDays);
    candidates = rankCandidates(all, { now: now(), newDays: config.newProductDays, showDiscount, recentCategoryIds: await store.recentCategoryIds(db, 3), random: deps.random });
    if (candidates.length === 0) {
      report.stopped = "No product is ready to post (in stock, visible, with a picture, not posted in the last days).";
      await alertFailures(deps, report);
      return report;
    }
  }

  let done = false;
  for (const candidate of candidates.slice(0, MAX_CANDIDATES_TRIED)) {
    done = await postProduct(candidate, platforms, showDiscount, options, deps, report);
    if (done) break;
  }
  if (!done && !report.stopped) report.stopped = "Could not make a post from the top products (see notes).";
  if (!dry) await alertFailures(deps, report);
  log(`finished: ${report.posts.length} new posts, ${report.retried.length} retries`);
  return report;
}

const dayStart = (ms: number) => dhakaDayStart(ms);

/* ------------------------------------------------------------------- clean up */

async function cleanStuck(deps: PipelineDeps, report: RunReport): Promise<void> {
  const now = (deps.now ?? Date.now)();
  const stuck = await store.loadStuck(deps.db, new Date(now - STUCK_AFTER_MS).toISOString());
  for (const row of stuck) {
    await store.updatePost(deps.db, row.id, { status: "failed", retryable: false, error_kind: "uncertain", error: "The job stopped before this post finished, so it is not known whether it went out. Check the page, then use Retry or Skip in Admin > Social." });
    report.notes.push(`${PLATFORM_LABEL[row.platform]} post #${row.id} was left unfinished by an earlier run; marked for you to check.`);
  }
}

/* ---------------------------------------------------------------------- retry */

async function retryFailed(deps: PipelineDeps, platforms: Platform[], report: RunReport): Promise<void> {
  const now = deps.now ?? Date.now;
  const rows = await store.loadRetryable(deps.db, platforms, deps.config.maxAttempts, new Date(now()).toISOString(), MAX_RETRIES_PER_RUN);
  for (const row of rows) {
    if (!row.product_id || !row.caption || !row.image_url) {
      await store.updatePost(deps.db, row.id, { status: "skipped", error: "The post has no product, caption or picture to retry." });
      continue;
    }
    const product = await store.loadProductNow(deps.db, row.product_id);
    let reason: string | null = null;
    if (!product || !product.is_visible || product.is_discontinued) reason = "the product is no longer in the shop";
    else if (!product.in_stock) reason = "the product is out of stock now";
    else if (product.selling_price === null || (row.price !== null && product.selling_price !== row.price)) reason = `the price changed (${row.price ?? "?"} to ${product.selling_price ?? "?"})`;
    if (reason) {
      await store.updatePost(deps.db, row.id, { status: "skipped", error: `Not retried: ${reason}.` });
      report.retried.push({ platform: row.platform, outcome: "skipped", detail: `post #${row.id}: ${reason}` });
      continue;
    }
    const result = await publish(deps, row.platform, row.caption, row.image_url);
    report.retried.push(await record(deps, row, result));
  }
}

async function publish(deps: PipelineDeps, platform: Platform, caption: string, imageUrl: string, imageBytes?: Uint8Array): Promise<PublishResult> {
  return (deps.publish ?? publishTo)(platform, { caption, imageUrl, imageBytes }, { env: deps.env, fetchImpl: deps.fetchImpl, sleep: deps.sleep });
}

/** Save what happened to a post and say it in the report. */
async function record(deps: PipelineDeps, row: store.PostRow, result: PublishResult): Promise<PostReport> {
  const now = (deps.now ?? Date.now)();
  const attempts = row.attempts + 1;
  if (result.ok) {
    await store.updatePost(deps.db, row.id, { status: "posted", attempts, error: null, error_kind: null, retryable: true, next_attempt_at: null, external_post_id: result.externalId, external_url: result.url, posted_at: new Date(now).toISOString() });
    return { platform: row.platform, outcome: "posted", detail: `post #${row.id}`, url: result.url };
  }
  const willRetry = result.retryable && attempts < deps.config.maxAttempts;
  const delay = result.retryAfterMs ?? deps.config.retryDelayMinutes * 60_000;
  await store.updatePost(deps.db, row.id, { status: "failed", attempts, error: result.message, error_kind: result.kind, retryable: result.retryable, next_attempt_at: willRetry ? new Date(now + delay).toISOString() : null });
  return { platform: row.platform, outcome: willRetry ? "retry-later" : "failed", detail: `post #${row.id}: ${result.kind}: ${short(result.message)}` };
}

/* ------------------------------------------------------------------- new post */

/** Make and send one product's post. Returns false when this product could not be used (the next one is tried). */
async function postProduct(candidate: Candidate, platforms: Platform[], showDiscount: boolean, options: RunOptions, deps: PipelineDeps, report: RunReport): Promise<boolean> {
  const { db, config } = deps;
  const now = deps.now ?? Date.now;
  const dry = options.mode === "dry-run";
  const discount = candidateDiscount(candidate, showDiscount);
  const label = `${candidate.name}${candidate.productCode ? ` (${candidate.productCode})` : ""}`;

  // 1. The caption (AI with fallbacks, checked).
  const description = stripTags(candidate.descriptionHtml) || candidate.name;
  const captionInput: CaptionInput = { name: candidate.name, description, price: candidate.sellingPrice, discountPercent: discount, productCode: candidate.productCode };
  const ai = deps.caption
    ? await deps.caption(captionInput)
    : await runAi(captionTask, captionInput, dry ? { config: { ...defaultAiConfig(), budgetMs: 60_000 } } : { ...supabaseDeps(db), config: { ...defaultAiConfig(), budgetMs: 60_000 } });
  if (!ai.ok) {
    report.notes.push(`${label}: no usable caption (${ai.error ?? "unknown"}). Skipped.`);
    return false;
  }
  const source = ai.source === "provider" ? `${ai.provider}` : "template";

  // 2. The pictures, one per shape needed.
  let photo: Buffer;
  try {
    photo = await downloadPhoto(candidate.imageUrl, deps.fetchImpl);
  } catch (error) {
    report.notes.push(`${label}: ${error instanceof Error ? error.message : "photo problem"}. Skipped.`);
    return false;
  }
  const sizes = [...new Set(platforms.map((p) => config.platforms[p].size))] as CreativeSize[];
  const pictures = new Map<CreativeSize, Buffer>();
  try {
    for (const size of sizes) {
      pictures.set(size, await (deps.render ?? renderCreative)({ size, name: candidate.name, price: candidate.sellingPrice, compareAtPrice: discount ? candidate.compareAtPrice : null, discountPercent: discount, siteHost: hostOf(deps.siteUrl), photo, cropEdgesPercent: config.image.cropEdgesPercent, descriptionHtml: candidate.descriptionHtml, categoryName: candidate.categoryName }));
    }
  } catch (error) {
    report.notes.push(`${label}: could not draw the picture (${error instanceof Error ? error.message : "unknown"}). Skipped.`);
    return false;
  }

  // 3. Per platform: the final text.
  const texts = new Map<Platform, { text: string; tags: string[]; link: string }>();
  for (const platform of platforms) {
    const link = productLink(deps.siteUrl, candidate.slug, platform);
    const tags = hashtagsFor({ slug: candidate.categorySlug, name: candidate.categoryName }, config, platform);
    texts.set(platform, { text: composePost({ platform, caption: ai.text, link, hashtags: tags }), tags, link });
  }
  report.product = { name: candidate.name, code: candidate.productCode, price: candidate.sellingPrice };
  report.caption = { text: ai.text, source };

  if (dry) {
    const dir = deps.outDir ?? "out/social-preview";
    mkdirSync(dir, { recursive: true });
    const stem = (candidate.productCode || candidate.id).replace(/[^A-Za-z0-9_-]+/g, "_");
    for (const [size, data] of pictures) writeFileSync(join(dir, `${stem}-${size.replace(":", "x")}.jpg`), data);
    for (const [platform, t] of texts) {
      writeFileSync(join(dir, `${stem}-${platform}.txt`), t.text);
      report.posts.push({ platform, outcome: "skipped", detail: `dry run: text and picture (${config.platforms[platform].size}) saved in ${dir}` });
    }
    return true;
  }

  // 4. Save the pictures where the platforms can fetch them.
  const upload = deps.upload ?? storageUploader(db);
  const urls = new Map<CreativeSize, string>();
  try {
    for (const [size, data] of pictures) urls.set(size, await upload(`${dhakaMonth(now())}/${candidate.id}-${size.replace(":", "x")}-${now()}.jpg`, data));
  } catch (error) {
    report.notes.push(`${label}: ${error instanceof Error ? error.message : "could not save the picture"}. Skipped.`);
    return false;
  }

  // 5. One row per platform, then post.
  const day = dhakaDate(now());
  const rows: { row: store.PostRow; bytes: Buffer }[] = [];
  for (const platform of platforms) {
    const size = config.platforms[platform].size;
    const t = texts.get(platform)!;
    const row = await store.insertPost(db, {
      product_id: candidate.id,
      platform,
      caption: t.text,
      hashtags: t.tags,
      image_url: urls.get(size)!,
      link_url: t.link,
      size,
      price: candidate.sellingPrice,
      ai_source: source,
      dedupe_key: `${candidate.id}:${platform}:${day}`,
      scheduled_at: new Date(now()).toISOString(),
    });
    if (row === "duplicate") {
      report.posts.push({ platform, outcome: "skipped", detail: "this product was already posted here today" });
      continue;
    }
    rows.push({ row, bytes: pictures.get(size)! });
  }
  if (rows.length === 0) {
    report.notes.push(`${label}: already posted today on every platform. Skipped.`);
    return false;
  }
  for (const { row, bytes } of rows) {
    const result = await publish(deps, row.platform, row.caption!, row.image_url!, bytes);
    report.posts.push(await record(deps, row, result));
  }
  return true;
}

function hostOf(url: string): string {
  try {
    const host = new URL(url).hostname;
    return isPlaceholderSite(url) ? "" : host;
  } catch {
    return "";
  }
}

/* ---------------------------------------------------------------------- alert */

/** One Telegram message for posts that failed for good and have not been reported yet. */
async function alertFailures(deps: PipelineDeps, report: RunReport): Promise<void> {
  const notify = deps.notify;
  if (!notify) return;
  const rows = await store.loadUnalerted(deps.db, deps.config.maxAttempts);
  if (rows.length === 0) return;
  const lines = rows.slice(0, 10).map((r) => `• ${PLATFORM_LABEL[r.platform]} · ${r.product_name ?? "a product"}${r.product_code ? ` (${r.product_code})` : ""} · ${r.error_kind ?? "failed"}: ${short(r.error ?? "", 140)}${r.price ? ` · ${formatPrice(r.price)}` : ""}`);
  const site = deps.siteUrl.replace(/\/+$/, "");
  const text = ["⚠️ MELVORA BD: a social post failed", "", ...lines, rows.length > 10 ? `…and ${rows.length - 10} more` : "", `Open admin: ${site}/admin/social`].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
  if (await notify(text)) await store.markAlerted(deps.db, rows.map((r) => r.id));
  else report.notes.push("Telegram did not accept the failure alert (or is not configured); it will be sent on the next run.");
}

/* --------------------------------------------------------------------- report */

/** The report as markdown (for the GitHub Summary page and the console). */
export function formatReport(report: RunReport): string {
  const lines: string[] = [`## Social posting${report.mode === "dry-run" ? " (dry run: nothing was posted)" : ""}`, ""];
  if (report.stopped) lines.push(`**${report.stopped}**`, "");
  if (report.product) lines.push(`Product: **${report.product.name}**${report.product.code ? ` (${report.product.code})` : ""}, ${formatPrice(report.product.price)}`, "");
  if (report.caption) lines.push(`Caption (${report.caption.source}):`, "", ...report.caption.text.split("\n").map((l) => `> ${l}`), "");
  const table = (title: string, rows: PostReport[]) => {
    if (rows.length === 0) return;
    lines.push(`### ${title}`, "", "| Platform | Result | Detail |", "|---|---|---|");
    for (const r of rows) lines.push(`| ${PLATFORM_LABEL[r.platform]} | ${r.outcome} | ${r.url ? r.url : short(r.detail.replace(/\|/g, "/"), 200)} |`);
    lines.push("");
  };
  table("New posts", report.posts);
  table("Retries", report.retried);
  if (report.notes.length > 0) lines.push("### Notes", "", ...report.notes.map((n) => `- ${n}`), "");
  return lines.join("\n");
}
