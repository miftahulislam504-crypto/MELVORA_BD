/**
 * Homepage content that the admin edits (Admin > Homepage). Pure functions only, so they are easy to test.
 *
 * Two places hold it:
 *   - app_settings, key "home": announcement bar, shopping benefits, special offer, flash-deal timer, "why choose us"
 *   - home_banners: the slider
 * Every value is checked when it is read, and anything missing or invalid falls back to the default below,
 * so an empty or broken row can never break the homepage.
 */

export const ICON_KEYS = ["truck", "cash", "shield", "headset", "return", "diamond", "bolt", "heart", "gift", "tag", "pin", "help", "package", "star"] as const;
export type IconKey = (typeof ICON_KEYS)[number];

export const ICON_LABELS: Record<IconKey, string> = {
  truck: "Delivery truck",
  cash: "Cash",
  shield: "Shield",
  headset: "Support headset",
  return: "Return arrow",
  diamond: "Diamond",
  bolt: "Lightning",
  heart: "Heart",
  gift: "Gift",
  tag: "Price tag",
  pin: "Location pin",
  help: "Help",
  package: "Package",
  star: "Star",
};

export interface AnnouncementItem {
  icon: IconKey;
  text: string;
}
export interface AnnouncementLink {
  icon: IconKey;
  label: string;
  href: string;
}
export interface FeatureItem {
  icon: IconKey;
  title: string;
  text: string;
  /** Optional link (a path on this site or an https address). */
  href: string | null;
}
export interface OfferContent {
  enabled: boolean;
  label: string;
  title: string;
  text: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string | null;
}
export interface FlashContent {
  enabled: boolean;
  title: string;
  subtitle: string;
  /** ISO time the deal ends. No end time means the section stays hidden. */
  endsAt: string | null;
}
export interface HomeContent {
  announcement: { enabled: boolean; items: AnnouncementItem[]; links: AnnouncementLink[] };
  benefits: { enabled: boolean; items: FeatureItem[] };
  offer: OfferContent;
  flash: FlashContent;
  why: { enabled: boolean; title: string; items: FeatureItem[] };
}

export const MAX_ITEMS = 6;

export const DEFAULT_HOME: HomeContent = {
  announcement: {
    enabled: true,
    items: [
      { icon: "truck", text: "Free Delivery Across Bangladesh" },
      { icon: "shield", text: "Cash on Delivery Available" },
    ],
    links: [
      { icon: "pin", label: "Track Order", href: "/track" },
      { icon: "help", label: "Help", href: "/contact" },
    ],
  },
  benefits: {
    enabled: true,
    items: [
      { icon: "truck", title: "Fast & Reliable Delivery", text: "Across Bangladesh", href: "/delivery" },
      { icon: "shield", title: "Cash on Delivery", text: "Pay when you receive", href: null },
      { icon: "headset", title: "Customer Support", text: "We are here to help", href: "/contact" },
      { icon: "return", title: "Easy Return Policy", text: "Read our return policy", href: "/returns" },
    ],
  },
  offer: { enabled: true, label: "Special Offer", title: "Get up to 70% OFF", text: "Don't miss out on our exclusive deals!", ctaLabel: "Shop the Deal", ctaHref: "/deals", imageUrl: null },
  flash: { enabled: true, title: "Flash Deals", subtitle: "Hurry up, these prices end soon", endsAt: null },
  why: {
    enabled: true,
    title: "Why Choose MELVORA BD?",
    items: [
      { icon: "diamond", title: "Quality Products", text: "Carefully picked for you", href: null },
      { icon: "shield", title: "Cash on Delivery", text: "Pay when you receive", href: null },
      { icon: "bolt", title: "Fast Delivery", text: "Across Bangladesh", href: "/delivery" },
      { icon: "heart", title: "Customer First", text: "Your satisfaction, our priority", href: null },
    ],
  },
};

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const clean = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return s.length > 0 && s.length <= max ? s : null;
};
const flag = (v: unknown, fallback: boolean): boolean => (typeof v === "boolean" ? v : fallback);

export const isIconKey = (v: unknown): v is IconKey => typeof v === "string" && (ICON_KEYS as readonly string[]).includes(v);

/** A path on this site ("/deals") or an https address. Nothing else (no javascript:, no "//host"). */
export function safeHref(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s.length === 0 || s.length > 300) return null;
  if (s.startsWith("/") && !s.startsWith("//") && !/[\s\\]/.test(s)) return s;
  try {
    return new URL(s).protocol === "https:" ? s : null;
  } catch {
    return null;
  }
}

/** A picture address: https only. */
export function safeImageUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s.length === 0 || s.length > 600) return null;
  try {
    return new URL(s).protocol === "https:" ? s : null;
  } catch {
    return null;
  }
}

/** An ISO date-time, or null. */
export function isoOrNull(v: unknown): string | null {
  if (typeof v !== "string" || v.trim() === "") return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function readList<T>(raw: unknown, read: (item: Record<string, unknown>) => T | null, fallback: T[]): T[] {
  if (!Array.isArray(raw)) return fallback;
  const out: T[] = [];
  for (const item of raw.slice(0, MAX_ITEMS)) {
    const parsed = read(rec(item));
    if (parsed) out.push(parsed);
  }
  return out;
}

const readAnnouncementItem = (r: Record<string, unknown>): AnnouncementItem | null => {
  const text = clean(r.text, 60);
  return text && isIconKey(r.icon) ? { icon: r.icon, text } : null;
};
const readAnnouncementLink = (r: Record<string, unknown>): AnnouncementLink | null => {
  const label = clean(r.label, 30);
  const href = safeHref(r.href);
  return label && href && isIconKey(r.icon) ? { icon: r.icon, label, href } : null;
};
const readFeature = (r: Record<string, unknown>): FeatureItem | null => {
  const title = clean(r.title, 40);
  if (!title || !isIconKey(r.icon)) return null;
  return { icon: r.icon, title, text: clean(r.text, 70) ?? "", href: safeHref(r.href) };
};

/** The stored "home" row to content, field by field falling back to the default. */
export function parseHomeContent(raw: unknown): HomeContent {
  const v = rec(raw);
  const a = rec(v.announcement);
  const b = rec(v.benefits);
  const o = rec(v.offer);
  const f = rec(v.flash);
  const w = rec(v.why);
  const d = DEFAULT_HOME;
  return {
    announcement: {
      enabled: flag(a.enabled, d.announcement.enabled),
      items: readList(a.items, readAnnouncementItem, d.announcement.items),
      links: readList(a.links, readAnnouncementLink, d.announcement.links),
    },
    benefits: { enabled: flag(b.enabled, d.benefits.enabled), items: readList(b.items, readFeature, d.benefits.items) },
    offer: {
      enabled: flag(o.enabled, d.offer.enabled),
      label: clean(o.label, 30) ?? d.offer.label,
      title: clean(o.title, 60) ?? d.offer.title,
      text: clean(o.text, 120) ?? d.offer.text,
      ctaLabel: clean(o.ctaLabel, 30) ?? d.offer.ctaLabel,
      ctaHref: safeHref(o.ctaHref) ?? d.offer.ctaHref,
      imageUrl: safeImageUrl(o.imageUrl),
    },
    flash: {
      enabled: flag(f.enabled, d.flash.enabled),
      title: clean(f.title, 40) ?? d.flash.title,
      subtitle: clean(f.subtitle, 80) ?? d.flash.subtitle,
      endsAt: isoOrNull(f.endsAt),
    },
    why: { enabled: flag(w.enabled, d.why.enabled), title: clean(w.title, 60) ?? d.why.title, items: readList(w.items, readFeature, d.why.items) },
  };
}

export type HomeErrors = Record<string, string>;

/** Strict check of what the admin typed. Every problem is reported, nothing is silently corrected. */
export function validateHomeContent(raw: unknown): { ok: true; value: HomeContent } | { ok: false; errors: HomeErrors } {
  const v = rec(raw);
  const errors: HomeErrors = {};
  const text = (path: string, value: unknown, max: number, label: string, required = true): string => {
    const s = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
    if (s.length === 0) {
      if (required) errors[path] = `${label} is required.`;
      return "";
    }
    if (s.length > max) errors[path] = `${label} can be at most ${max} characters.`;
    return s;
  };
  const href = (path: string, value: unknown, label: string, required = true): string => {
    const s = typeof value === "string" ? value.trim() : "";
    if (s.length === 0) {
      if (required) errors[path] = `${label} is required.`;
      return "";
    }
    const ok = safeHref(s);
    if (!ok) errors[path] = `${label} must start with / (a page on this site) or https://.`;
    return ok ?? "";
  };
  const icon = (path: string, value: unknown): IconKey => {
    if (isIconKey(value)) return value;
    errors[path] = "Choose an icon.";
    return "star";
  };
  const list = (path: string, value: unknown): Record<string, unknown>[] => {
    if (!Array.isArray(value)) {
      errors[path] = "Invalid list.";
      return [];
    }
    if (value.length > MAX_ITEMS) errors[path] = `At most ${MAX_ITEMS} items.`;
    return value.slice(0, MAX_ITEMS).map(rec);
  };

  const a = rec(v.announcement);
  const announcement = {
    enabled: a.enabled === true,
    items: list("announcement.items", a.items).map((it, i) => ({ icon: icon(`announcement.items.${i}.icon`, it.icon), text: text(`announcement.items.${i}.text`, it.text, 60, "Text") })),
    links: list("announcement.links", a.links).map((it, i) => ({
      icon: icon(`announcement.links.${i}.icon`, it.icon),
      label: text(`announcement.links.${i}.label`, it.label, 30, "Label"),
      href: href(`announcement.links.${i}.href`, it.href, "Link"),
    })),
  };

  const feature = (base: string) => (it: Record<string, unknown>, i: number): FeatureItem => ({
    icon: icon(`${base}.${i}.icon`, it.icon),
    title: text(`${base}.${i}.title`, it.title, 40, "Title"),
    text: text(`${base}.${i}.text`, it.text, 70, "Text", false),
    href: href(`${base}.${i}.href`, it.href, "Link", false) || null,
  });
  const b = rec(v.benefits);
  const benefits = { enabled: b.enabled === true, items: list("benefits.items", b.items).map(feature("benefits.items")) };

  const o = rec(v.offer);
  const imageRaw = typeof o.imageUrl === "string" ? o.imageUrl.trim() : "";
  if (imageRaw && !safeImageUrl(imageRaw)) errors["offer.imageUrl"] = "The picture address must start with https://.";
  const offer: OfferContent = {
    enabled: o.enabled === true,
    label: text("offer.label", o.label, 30, "Label"),
    title: text("offer.title", o.title, 60, "Headline"),
    text: text("offer.text", o.text, 120, "Text", false),
    ctaLabel: text("offer.ctaLabel", o.ctaLabel, 30, "Button text"),
    ctaHref: href("offer.ctaHref", o.ctaHref, "Button link"),
    imageUrl: safeImageUrl(imageRaw),
  };

  const f = rec(v.flash);
  const endsRaw = typeof f.endsAt === "string" ? f.endsAt.trim() : "";
  const endsAt = endsRaw === "" ? null : isoOrNull(endsRaw);
  if (endsRaw !== "" && endsAt === null) errors["flash.endsAt"] = "Enter a valid date and time.";
  const flash: FlashContent = { enabled: f.enabled === true, title: text("flash.title", f.title, 40, "Title"), subtitle: text("flash.subtitle", f.subtitle, 80, "Subtitle", false), endsAt };

  const w = rec(v.why);
  const why = { enabled: w.enabled === true, title: text("why.title", w.title, 60, "Title"), items: list("why.items", w.items).map(feature("why.items")) };

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { announcement, benefits, offer, flash, why } };
}

// ---------------------------------------------------------------------------------------------------------------------
// Slider banners

export interface HomeBanner {
  id: number;
  badge: string | null;
  title: string;
  highlight: string | null;
  subtitle: string | null;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  cta2Label: string | null;
  cta2Href: string | null;
  sortOrder: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

/** Shown when the admin has not added any banner yet (or the table is not installed yet). */
export const DEFAULT_BANNER: HomeBanner = {
  id: 0,
  badge: "Premium Shopping Experience",
  title: "Everyday style, delivered to your door.",
  highlight: "door.",
  subtitle: "Quality products, delivered across Bangladesh.",
  imageUrl: null,
  ctaLabel: "Shop Now",
  ctaHref: "/shop",
  cta2Label: "Browse Categories",
  cta2Href: "/categories",
  sortOrder: 0,
  isActive: true,
  startsAt: null,
  endsAt: null,
};

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** A database row to a banner, or null when it is unusable. */
export function toBanner(raw: unknown): HomeBanner | null {
  const r = rec(raw);
  const id = Number(r.id);
  const title = str(r.title);
  if (!Number.isInteger(id) || id < 1 || !title) return null;
  const ctaHref = safeHref(r.cta_href);
  const cta2Href = safeHref(r.cta2_href);
  return {
    id,
    badge: str(r.badge),
    title,
    highlight: str(r.highlight),
    subtitle: str(r.subtitle),
    imageUrl: safeImageUrl(r.image_url),
    ctaLabel: ctaHref ? str(r.cta_label) : null,
    ctaHref,
    cta2Label: cta2Href ? str(r.cta2_label) : null,
    cta2Href,
    sortOrder: Number.isInteger(Number(r.sort_order)) ? Number(r.sort_order) : 0,
    isActive: r.is_active !== false,
    startsAt: isoOrNull(r.starts_at),
    endsAt: isoOrNull(r.ends_at),
  };
}

/** The banners the shop may show right now, in order. Each is checked against its own dates (the database filters too). */
export function liveBanners(banners: HomeBanner[], now: Date = new Date()): HomeBanner[] {
  const t = now.getTime();
  return banners
    .filter((b) => b.isActive && (!b.startsAt || Date.parse(b.startsAt) <= t) && (!b.endsAt || Date.parse(b.endsAt) > t))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

export type BannerErrors = Record<string, string>;

/** What the admin may save for a banner (database column names). */
export function validateBanner(raw: unknown): { ok: true; row: Record<string, unknown> } | { ok: false; errors: BannerErrors } {
  const v = rec(raw);
  const errors: BannerErrors = {};
  const field = (key: string, max: number, label: string, required = false): string | null => {
    const s = typeof v[key] === "string" ? (v[key] as string).replace(/\s+/g, " ").trim() : "";
    if (s.length === 0) {
      if (required) errors[key] = `${label} is required.`;
      return null;
    }
    if (s.length > max) errors[key] = `${label} can be at most ${max} characters.`;
    return s;
  };
  const link = (key: string): string | null => {
    const s = typeof v[key] === "string" ? (v[key] as string).trim() : "";
    if (s === "") return null;
    const ok = safeHref(s);
    if (!ok) errors[key] = "Must start with / (a page on this site) or https://.";
    return ok;
  };
  const title = field("title", 90, "Headline", true);
  const highlight = field("highlight", 40, "Highlighted words");
  if (title && highlight && !title.includes(highlight)) errors.highlight = "These words must appear in the headline exactly.";
  const imageRaw = typeof v.imageUrl === "string" ? v.imageUrl.trim() : "";
  if (imageRaw && !safeImageUrl(imageRaw)) errors.imageUrl = "The picture address must start with https://.";
  const ctaLabel = field("ctaLabel", 30, "Button text");
  const ctaHref = link("ctaHref");
  const cta2Label = field("cta2Label", 30, "Second button text");
  const cta2Href = link("cta2Href");
  if (ctaLabel && !ctaHref && !errors.ctaHref) errors.ctaHref = "Add a link for this button.";
  if (cta2Label && !cta2Href && !errors.cta2Href) errors.cta2Href = "Add a link for this button.";

  const sort = v.sortOrder === undefined || v.sortOrder === "" ? 0 : Number(v.sortOrder);
  if (!Number.isInteger(sort) || sort < 0 || sort > 999) errors.sortOrder = "Enter a whole number from 0 to 999.";

  const startRaw = typeof v.startsAt === "string" ? v.startsAt.trim() : "";
  const endRaw = typeof v.endsAt === "string" ? v.endsAt.trim() : "";
  const startsAt = startRaw === "" ? null : isoOrNull(startRaw);
  const endsAt = endRaw === "" ? null : isoOrNull(endRaw);
  if (startRaw !== "" && startsAt === null) errors.startsAt = "Enter a valid date and time.";
  if (endRaw !== "" && endsAt === null) errors.endsAt = "Enter a valid date and time.";
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) errors.endsAt = "The end must be after the start.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    row: {
      badge: field("badge", 40, "Badge"),
      title,
      highlight,
      subtitle: field("subtitle", 140, "Subtitle"),
      image_url: safeImageUrl(imageRaw),
      cta_label: ctaLabel,
      cta_href: ctaHref,
      cta2_label: cta2Label,
      cta2_href: cta2Href,
      sort_order: sort,
      is_active: v.isActive !== false,
      starts_at: startsAt,
      ends_at: endsAt,
    },
  };
}

/** "Everyday style, delivered to your door." + "door." -> ["Everyday style, delivered to your ", "door.", ""]. */
export function splitHeadline(title: string, highlight: string | null): [string, string, string] {
  if (!highlight) return [title, "", ""];
  const at = title.lastIndexOf(highlight);
  if (at < 0) return [title, "", ""];
  return [title.slice(0, at), highlight, title.slice(at + highlight.length)];
}

// ---------------------------------------------------------------------------------------------------------------------
// Flash-deal countdown and Bangladesh time

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  done: boolean;
}

/** Time left until `endsAt`. Everything is zero and done is true once the time has passed (or the date is invalid). */
export function countdownParts(endsAt: string | null, now: number = Date.now()): CountdownParts {
  const end = endsAt ? Date.parse(endsAt) : Number.NaN;
  if (Number.isNaN(end) || end <= now) return { days: 0, hours: 0, minutes: 0, seconds: 0, done: true };
  const total = Math.floor((end - now) / 1000);
  return { days: Math.floor(total / 86_400), hours: Math.floor((total % 86_400) / 3600), minutes: Math.floor((total % 3600) / 60), seconds: total % 60, done: false };
}

/** Flash deals are on when the section is switched on and the end time is still ahead. */
export const flashIsLive = (flash: FlashContent, now: number = Date.now()): boolean => flash.enabled && flash.endsAt !== null && Date.parse(flash.endsAt) > now;

const DHAKA_OFFSET_MS = 6 * 3600 * 1000;

/** ISO time to the value of a datetime-local field in Bangladesh time ("2026-11-20T23:59"). */
export function toDhakaInput(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t + DHAKA_OFFSET_MS).toISOString().slice(0, 16);
}

/** The value of a datetime-local field, read as Bangladesh time, to an ISO time. Empty or invalid gives "". */
export function fromDhakaInput(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return "";
  const t = Date.parse(`${value}:00.000Z`);
  return Number.isNaN(t) ? "" : new Date(t - DHAKA_OFFSET_MS).toISOString();
}

/** "556+ products" like the design; small counts are exact ("1 product", "7 products"). */
export function productCountLabel(count: number | null): string {
  if (count === null || count < 1) return "";
  if (count === 1) return "1 product";
  return count < 10 ? `${count} products` : `${count}+ products`;
}
