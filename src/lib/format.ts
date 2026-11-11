const numberFormat = new Intl.NumberFormat("en-BD", { maximumFractionDigits: 0 });

/** 549 -> "৳549". Returns an empty string for missing or invalid values. */
export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  return `৳${numberFormat.format(Math.round(value))}`;
}

/** Whole-number discount between the struck-through price and the selling price, or null when there is none. */
export function discountPercent(selling: number | null | undefined, compareAt: number | null | undefined): number | null {
  if (!selling || !compareAt || selling <= 0 || compareAt <= selling) return null;
  const percent = Math.round(((compareAt - selling) / compareAt) * 100);
  return percent >= 1 ? percent : null;
}

const entities: Record<string, string> = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&amp;": "&" };

/** Plain text from the already-sanitized product description. Used only for meta descriptions and structured data. */
export function stripTags(html: string | null | undefined): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|li|h3|h4|tr|ul|ol|table)>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(nbsp|lt|gt|quot|#39|amp);/g, (m) => entities[m] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

/** Shorten at a word boundary and add an ellipsis. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const dateTimeFormat = new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });

/** "7 Nov 2026, 4:30 pm" in Bangladesh time. Returns an empty string for a missing or invalid date. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : dateTimeFormat.format(date);
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". Returns an empty string for a missing or invalid date. */
export function formatAgo(value: string | null | undefined, now: Date = new Date()): string {
  if (!value) return "";
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.floor((now.getTime() - then) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}
