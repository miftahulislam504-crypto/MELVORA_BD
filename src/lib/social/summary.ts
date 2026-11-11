import { platformReadiness, type SocialConfig, type SocialSettings } from "./config";
import { PLATFORMS, PLATFORM_LABEL, type CreativeSize, type Env, type Platform, type PostStatus } from "./types";

/** What the Admin > Social screen shows. Built from the settings, the config and the latest posts. Pure: easy to test. */

export interface PostRowForView {
  id: number;
  platform: Platform;
  status: PostStatus;
  caption: string | null;
  image_url: string | null;
  external_url: string | null;
  error: string | null;
  error_kind: string | null;
  attempts: number;
  retryable: boolean;
  created_at: string;
  posted_at: string | null;
  next_attempt_at: string | null;
  product_name: string | null;
  product_code: string | null;
}

/** What a person should understand at a glance. */
export type PostState = "posted" | "queued" | "retrying" | "needs_you" | "skipped";

export interface PostView {
  id: number;
  platform: Platform;
  platformLabel: string;
  state: PostState;
  productName: string;
  productCode: string | null;
  captionPreview: string;
  imageUrl: string | null;
  url: string | null;
  error: string | null;
  errorKind: string | null;
  attempts: number;
  createdAt: string;
  postedAt: string | null;
  nextAttemptAt: string | null;
  canRetry: boolean;
  canSkip: boolean;
}

export interface PlatformView {
  platform: Platform;
  label: string;
  on: boolean;
  ready: boolean;
  missing: string[];
  size: CreativeSize;
}

export interface SocialOverview {
  settings: SocialSettings;
  platforms: PlatformView[];
  postedToday: number;
  needsYou: number;
  recent: PostView[];
  warnings: string[];
}

export function postState(row: Pick<PostRowForView, "status" | "retryable" | "attempts">, maxAttempts: number): PostState {
  if (row.status === "posted") return "posted";
  if (row.status === "skipped") return "skipped";
  if (row.status === "queued") return "queued";
  return row.retryable && row.attempts < maxAttempts ? "retrying" : "needs_you";
}

const preview = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 220);

export function summarizeSocial(input: { settings: SocialSettings; config: SocialConfig; env: Env; recent: PostRowForView[]; todayCount: number; warnings: string[] }): SocialOverview {
  const { settings, config } = input;
  const ready = platformReadiness(input.env);
  const platforms: PlatformView[] = PLATFORMS.map((platform) => {
    const r = ready.find((x) => x.platform === platform)!;
    return { platform, label: PLATFORM_LABEL[platform], on: settings.platforms[platform], ready: r.ready, missing: r.missing, size: config.platforms[platform].size };
  });
  const recent: PostView[] = input.recent.map((row) => {
    const state = postState(row, config.maxAttempts);
    return {
      id: row.id,
      platform: row.platform,
      platformLabel: PLATFORM_LABEL[row.platform],
      state,
      productName: row.product_name ?? "(product removed)",
      productCode: row.product_code,
      captionPreview: preview(row.caption),
      imageUrl: row.image_url,
      url: row.external_url,
      error: row.error,
      errorKind: row.error_kind,
      attempts: row.attempts,
      createdAt: row.created_at,
      postedAt: row.posted_at,
      nextAttemptAt: row.next_attempt_at,
      canRetry: row.status === "failed",
      canSkip: row.status === "failed" || row.status === "queued",
    };
  });
  return { settings, platforms, postedToday: input.todayCount, needsYou: recent.filter((r) => r.state === "needs_you").length, recent, warnings: input.warnings };
}
