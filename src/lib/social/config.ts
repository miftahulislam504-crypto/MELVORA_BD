import { PLATFORMS, PLATFORM_ENV, SIZES, type CreativeSize, type Env, type Platform } from "./types";

/**
 * Two sources of settings:
 *  - config/social.json: things that change rarely and need a deploy (picture shapes, hashtags, retry rules). Read with parseSocialConfig.
 *  - app_settings row "social" (Admin > Social): things the owner flips often (on/off, posts per day, repeat gap, platforms). Read with parseSocialSettings.
 * Both fall back to safe defaults field by field, so a typo never stops the job.
 */

export interface SocialConfig {
  newProductDays: number;
  maxAttempts: number;
  retryDelayMinutes: number;
  showDiscount: boolean;
  platforms: Record<Platform, { size: CreativeSize }>;
  hashtags: { base: string[]; perPlatform: Record<Platform, number>; byCategory: Record<string, string[]> };
  image: { cropEdgesPercent: number };
}

export const DEFAULT_SOCIAL_CONFIG: SocialConfig = {
  newProductDays: 7,
  maxAttempts: 3,
  retryDelayMinutes: 30,
  showDiscount: true,
  platforms: { telegram: { size: "4:5" }, facebook: { size: "4:5" }, instagram: { size: "4:5" } },
  hashtags: { base: ["MIxShopBD", "OnlineShopBD", "CashOnDelivery"], perPlatform: { telegram: 5, facebook: 5, instagram: 10 }, byCategory: {} },
  image: { cropEdgesPercent: 0 },
};

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const int = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);
const num = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()) : []);

/** The JSON file to a complete config. Every problem is reported in `warnings` and the default is used for that field. */
export function parseSocialConfig(raw: unknown): { config: SocialConfig; warnings: string[] } {
  const warnings: string[] = [];
  const v = obj(raw);
  const d = DEFAULT_SOCIAL_CONFIG;
  const pick = <T>(value: T | null, fallback: T, name: string, present: boolean): T => {
    if (value !== null) return value;
    if (present) warnings.push(`${name} is not valid; using ${JSON.stringify(fallback)}.`);
    return fallback;
  };
  const has = (o: Record<string, unknown>, k: string) => o[k] !== undefined;

  const platforms = {} as SocialConfig["platforms"];
  const p = obj(v.platforms);
  for (const name of PLATFORMS) {
    const size = obj(p[name]).size;
    if (typeof size === "string" && (SIZES as readonly string[]).includes(size)) platforms[name] = { size: size as CreativeSize };
    else {
      if (size !== undefined) warnings.push(`platforms.${name}.size must be one of ${SIZES.join(", ")}; using ${d.platforms[name].size}.`);
      platforms[name] = { ...d.platforms[name] };
    }
  }

  const h = obj(v.hashtags);
  const perPlatform = {} as Record<Platform, number>;
  const pp = obj(h.perPlatform);
  for (const name of PLATFORMS) perPlatform[name] = pick(int(pp[name], 0, 30), d.hashtags.perPlatform[name], `hashtags.perPlatform.${name}`, has(pp, name));
  const byCategory: Record<string, string[]> = {};
  for (const [slug, tags] of Object.entries(obj(h.byCategory))) {
    const list = strings(tags);
    if (list.length > 0) byCategory[slug.toLowerCase()] = list;
    else warnings.push(`hashtags.byCategory.${slug} should be a list of words; ignored.`);
  }
  const base = strings(h.base);

  const config: SocialConfig = {
    newProductDays: pick(int(v.newProductDays, 0, 90), d.newProductDays, "newProductDays", has(v, "newProductDays")),
    maxAttempts: pick(int(v.maxAttempts, 1, 10), d.maxAttempts, "maxAttempts", has(v, "maxAttempts")),
    retryDelayMinutes: pick(int(v.retryDelayMinutes, 1, 1440), d.retryDelayMinutes, "retryDelayMinutes", has(v, "retryDelayMinutes")),
    showDiscount: typeof v.showDiscount === "boolean" ? v.showDiscount : d.showDiscount,
    platforms,
    hashtags: { base: h.base === undefined ? [...d.hashtags.base] : base, perPlatform, byCategory },
    image: { cropEdgesPercent: pick(num(obj(v.image).cropEdgesPercent, 0, 15), d.image.cropEdgesPercent, "image.cropEdgesPercent", has(obj(v.image), "cropEdgesPercent")) },
  };
  return { config, warnings };
}

/* -------------------------------------------------------------- settings row */

export interface SocialSettings {
  /** Master switch. Posting starts OFF. */
  enabled: boolean;
  /** New products posted per day (each goes to every switched-on platform). */
  perDay: number;
  /** A product is not posted again for this many days. */
  cooldownDays: number;
  platforms: Record<Platform, boolean>;
}

export const DEFAULT_SOCIAL_SETTINGS: SocialSettings = { enabled: false, perDay: 3, cooldownDays: 14, platforms: { telegram: true, facebook: false, instagram: false } };

/** The stored row to settings, field by field falling back to the default. */
export function parseSocialSettings(raw: unknown): SocialSettings {
  const v = obj(raw);
  const d = DEFAULT_SOCIAL_SETTINGS;
  return {
    enabled: typeof v.enabled === "boolean" ? v.enabled : d.enabled,
    perDay: int(v.per_day, 1, 10) ?? d.perDay,
    cooldownDays: int(v.cooldown_days, 0, 365) ?? d.cooldownDays,
    platforms: {
      telegram: typeof v.telegram === "boolean" ? v.telegram : d.platforms.telegram,
      facebook: typeof v.facebook === "boolean" ? v.facebook : d.platforms.facebook,
      instagram: typeof v.instagram === "boolean" ? v.instagram : d.platforms.instagram,
    },
  };
}

export type SocialSettingsErrors = Partial<Record<"perDay" | "cooldownDays" | "platforms" | "enabled", string>>;

/** Strict check of what the admin sent. Every problem is reported, nothing is silently corrected. */
export function validateSocialSettings(raw: unknown): { ok: true; value: SocialSettings } | { ok: false; errors: SocialSettingsErrors } {
  const v = obj(raw);
  const errors: SocialSettingsErrors = {};
  if (typeof v.enabled !== "boolean") errors.enabled = "Choose on or off.";
  const perDay = int(v.perDay, 1, 10);
  if (perDay === null) errors.perDay = "Enter a whole number of posts from 1 to 10.";
  const cooldownDays = int(v.cooldownDays, 0, 365);
  if (cooldownDays === null) errors.cooldownDays = "Enter a whole number of days from 0 to 365.";
  const pl = obj(v.platforms);
  const platforms = {} as Record<Platform, boolean>;
  for (const name of PLATFORMS) {
    if (typeof pl[name] !== "boolean") errors.platforms = "Choose on or off for every platform.";
    platforms[name] = pl[name] === true;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { enabled: v.enabled as boolean, perDay: perDay as number, cooldownDays: cooldownDays as number, platforms } };
}

/** Settings to the stored row. */
export const toStoredSocial = (s: SocialSettings) => ({ enabled: s.enabled, per_day: s.perDay, cooldown_days: s.cooldownDays, telegram: s.platforms.telegram, facebook: s.platforms.facebook, instagram: s.platforms.instagram });

/* ----------------------------------------------------------------- readiness */

export interface PlatformReadiness {
  platform: Platform;
  ready: boolean;
  /** Names (never values) of the environment variables still missing. */
  missing: string[];
}

export function platformReadiness(env: Env): PlatformReadiness[] {
  return PLATFORMS.map((platform) => {
    const missing = PLATFORM_ENV[platform].filter((name) => !env[name]);
    return { platform, ready: missing.length === 0, missing };
  });
}
