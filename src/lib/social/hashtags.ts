import type { SocialConfig } from "./config";
import type { Platform } from "./types";

/** "Men's Fashion" -> "MensFashion". Keeps letters (Bengali too), marks and digits; returns null when nothing usable is left. */
export function toHashtag(text: string): string | null {
  const words = text
    .replace(/['’`]/g, "")
    .split(/[^\p{L}\p{M}\p{N}_]+/u)
    .filter(Boolean)
    .map((w) => w.charAt(0).toLocaleUpperCase() + w.slice(1));
  const tag = words.join("");
  if (tag.length < 2 || tag.length > 40 || !/\p{L}/u.test(tag)) return null;
  return tag;
}

/**
 * Tags for one post, without the # sign: the shop's own tag first, then the category's name and the extra words set for
 * that category in config/social.json, then the rest of the shared tags. No repeats (any letter case), at most the platform's limit.
 */
export function hashtagsFor(category: { slug: string | null; name: string | null }, config: SocialConfig, platform: Platform): string[] {
  const limit = config.hashtags.perPlatform[platform];
  if (limit <= 0) return [];
  const extra = category.slug ? (config.hashtags.byCategory[category.slug.toLowerCase()] ?? []) : [];
  const own = category.name ? [category.name] : [];
  const ordered = [...config.hashtags.base.slice(0, 1), ...own, ...extra, ...config.hashtags.base.slice(1)];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ordered) {
    const tag = toHashtag(raw);
    if (!tag) continue;
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= limit) break;
  }
  return out;
}
