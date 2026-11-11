import type { Platform } from "./types";

/** The longest text each platform takes (Telegram: a photo caption). */
export const TEXT_LIMIT: Record<Platform, number> = { telegram: 1024, facebook: 2000, instagram: 2200 };

/** True when the address is not a real public site (the placeholder the app uses when NEXT_PUBLIC_SITE_URL is not set). */
export function isPlaceholderSite(siteUrl: string): boolean {
  try {
    const host = new URL(siteUrl).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host.endsWith(".local") || host === "";
  } catch {
    return true;
  }
}

/**
 * The product link for a post. Telegram and Facebook get tracking words so Phase 8 analytics can tell where visitors came from.
 * Instagram does not make links clickable, so it gets the address without "https://" as plain text.
 */
export function productLink(siteUrl: string, slug: string, platform: Platform): string {
  const base = `${siteUrl.replace(/\/+$/, "")}/product/${encodeURIComponent(slug)}`;
  if (platform === "instagram") return base.replace(/^https?:\/\//i, "");
  return `${base}?utm_source=${platform}&utm_medium=social&utm_campaign=auto`;
}

export interface ComposeInput {
  platform: Platform;
  caption: string;
  link: string;
  /** Without the # sign. */
  hashtags: string[];
}

/** caption, then the link, then the tags; shortened (tags first, then the caption) if the platform's limit would be passed. */
export function composePost({ platform, caption, link, hashtags }: ComposeInput): string {
  const limit = TEXT_LIMIT[platform];
  const label = platform === "instagram" ? "ওয়েবসাইট:" : "অর্ডার করুন:";
  const build = (cap: string, tags: string[]) => [cap.trim(), `${label} ${link}`, tags.length > 0 ? tags.map((t) => `#${t}`).join(" ") : ""].filter(Boolean).join("\n\n");

  let tags = [...hashtags];
  let text = build(caption, tags);
  while (text.length > limit && tags.length > 0) {
    tags = tags.slice(0, -1);
    text = build(caption, tags);
  }
  if (text.length <= limit) return text;

  // Still too long without tags: cut the caption at the last sentence end (or word) that fits.
  const room = limit - build("", []).length - 1;
  const cut = caption.slice(0, Math.max(0, room));
  const stop = Math.max(cut.lastIndexOf("।"), cut.lastIndexOf("."), cut.lastIndexOf("!"));
  const short = stop > room * 0.5 ? cut.slice(0, stop + 1) : cut.slice(0, Math.max(cut.lastIndexOf(" "), 0) || cut.length);
  return build(short, []);
}
