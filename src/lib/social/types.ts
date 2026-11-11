/** Shared types for the social content engine (Phase 6). Pure types and constants: safe to import from the app and from automation scripts. */

export const PLATFORMS = ["telegram", "facebook", "instagram"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const SIZES = ["1:1", "4:5", "9:16"] as const;
export type CreativeSize = (typeof SIZES)[number];

/** Pixel size of each creative shape. Instagram feed accepts 4:5 to 1.91:1, so 4:5 is the tallest feed shape. */
export const SIZE_PX: Record<CreativeSize, { width: number; height: number }> = {
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "9:16": { width: 1080, height: 1920 },
};

export const PLATFORM_LABEL: Record<Platform, string> = { telegram: "Telegram", facebook: "Facebook", instagram: "Instagram" };

/** Environment variables each platform needs (names only, never values). */
export const PLATFORM_ENV: Record<Platform, string[]> = {
  telegram: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHANNEL_ID"],
  facebook: ["META_PAGE_ID", "META_PAGE_ACCESS_TOKEN"],
  instagram: ["META_IG_USER_ID", "META_PAGE_ACCESS_TOKEN"],
};

export type Env = Record<string, string | undefined>;
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** A product that may be posted (one row from the social_candidates database function). */
export interface Candidate {
  id: string;
  name: string;
  slug: string;
  productCode: string | null;
  categoryId: number | null;
  categorySlug: string | null;
  categoryName: string | null;
  descriptionHtml: string | null;
  sellingPrice: number;
  compareAtPrice: number | null;
  createdAt: string;
  imageUrl: string;
  isMirrored: boolean;
}

export type PostStatus = "queued" | "posted" | "failed" | "skipped";

export type PublishErrorKind =
  | "not_configured"
  | "auth"
  | "rate_limit"
  | "rejected"
  | "network"
  | "timeout"
  | "server"
  | "bad_response"
  /** The request may have reached the platform, so posting again could post twice. Needs a person to look. */
  | "uncertain";

export type PublishResult =
  | { ok: true; externalId: string; url: string | null }
  | { ok: false; kind: PublishErrorKind; message: string; retryable: boolean; retryAfterMs?: number };

export interface PublishInput {
  caption: string;
  /** Public address of the picture (the platforms fetch it from here). */
  imageUrl: string;
  /** The picture itself, when the job has it (Telegram then uploads it instead of asking Telegram to fetch the address). */
  imageBytes?: Uint8Array;
}
