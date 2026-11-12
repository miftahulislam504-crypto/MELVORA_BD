/**
 * Rate limits for the public API routes (orders, tracking, adding an order to an account, cart check).
 * Pure logic with the counter passed in, so it runs in tests; src/lib/rate-limit-server.ts connects it to the database
 * function rate_limit_hit (supabase/migrations/0009_hardening.sql).
 *
 * Why the limits are generous: many mobile networks in Bangladesh put hundreds of customers behind one address, so a
 * per-address limit has to leave room for all of them. The strict limit that matters is per ORDER NUMBER on /api/track
 * and /api/account/claim: tracking needs the order number plus the phone number, and this makes guessing the phone
 * number for someone else's order impractical however many addresses an attacker uses.
 */

export interface Rule {
  scope: string;
  limit: number;
  windowSeconds: number;
  message: string;
}

const wait = "Please wait a little and try again.";

export const RULES = {
  /** New orders from one network address. The database also allows 5 orders per phone number per hour. */
  ordersIp: { scope: "orders-ip", limit: 30, windowSeconds: 3600, message: `Too many orders were sent from your connection. ${wait}` },
  /** Order lookups from one network address. */
  trackIp: { scope: "track-ip", limit: 60, windowSeconds: 600, message: `Too many lookups from your connection. ${wait}` },
  /** Lookups for one order number, from anywhere. This is what stops phone-number guessing. */
  trackOrder: { scope: "track-order", limit: 15, windowSeconds: 3600, message: `Too many attempts for this order number. ${wait}` },
  claimIp: { scope: "claim-ip", limit: 30, windowSeconds: 3600, message: `Too many attempts from your connection. ${wait}` },
  claimOrder: { scope: "claim-order", limit: 15, windowSeconds: 3600, message: `Too many attempts for this order number. ${wait}` },
  /** Cart price checks: cheap and public, so only a high ceiling against floods. */
  cartIp: { scope: "cart-ip", limit: 240, windowSeconds: 60, message: `Too many requests. ${wait}` },
  /** The home page's endless product list: one request per screenful of scrolling. */
  productsIp: { scope: "products-ip", limit: 120, windowSeconds: 60, message: `Too many requests. ${wait}` },
} as const satisfies Record<string, Rule>;

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;

/** The first four 16-bit groups of an IPv6 address (its /64 network), or null if the text is not an IPv6 address. */
export function ipv6Network(ip: string): string | null {
  const text = ip.toLowerCase().split("%")[0];
  if (!/^[0-9a-f:.]+$/.test(text) || !text.includes(":")) return null;
  // An embedded IPv4 tail (::ffff:1.2.3.4) is two groups.
  const tail = /^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(text);
  let normal = text;
  if (tail) {
    const parts = tail[2].split(".").map(Number);
    if (parts.some((n) => n > 255)) return null;
    normal = `${tail[1]}${((parts[0] << 8) | parts[1]).toString(16)}:${((parts[2] << 8) | parts[3]).toString(16)}`;
  }
  const halves = normal.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...rest];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.slice(0, 4).map((g) => g.padStart(4, "0")).join(":");
}

/**
 * The visitor's network address as Cloudflare reports it (cf-connecting-ip is set by Cloudflare and replaced if a visitor
 * sends their own). Without it (local runs) there is no address and the per-address limits are skipped rather than
 * lumping everybody into one bucket. IPv6 visitors are grouped by /64, because one home or phone gets a whole /64.
 */
export function clientAddress(headers: Headers): string | null {
  const raw = (headers.get("cf-connecting-ip") ?? "").trim();
  if (!raw || raw.length > 45) return null;
  if (IPV4.test(raw)) return raw.split(".").every((part) => Number(part) <= 255) ? raw : null;
  const network = ipv6Network(raw);
  return network ? `${network}::/64` : null;
}

const hex = (bytes: ArrayBuffer): string => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** "<scope>:<keyed hash of the subject>": addresses are never stored as they are. */
export async function limitKey(scope: string, subject: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${scope}:${subject}`));
  return `${scope}:${hex(signature).slice(0, 40)}`;
}

export type Hit = (key: string, limit: number, windowSeconds: number) => Promise<{ allowed: boolean; retryAfter: number }>;

export interface Check {
  rule: Rule;
  /** What is being counted (an address or an order number). null skips this check. */
  subject: string | null;
}

export type LimitResult = { blocked: false } | { blocked: true; retryAfter: number; message: string };

/**
 * Counts one hit for every check, in order, and stops at the first one that is over its limit.
 * If the counter itself fails (database trouble), the request is let through: a broken counter must not stop customers ordering.
 */
export async function checkRateLimits(checks: Check[], deps: { hit: Hit; secret: string; onError?: (error: unknown) => void }): Promise<LimitResult> {
  for (const { rule, subject } of checks) {
    if (!subject) continue;
    try {
      const result = await deps.hit(await limitKey(rule.scope, subject, deps.secret), rule.limit, rule.windowSeconds);
      if (!result.allowed) return { blocked: true, retryAfter: result.retryAfter, message: rule.message };
    } catch (error) {
      deps.onError?.(error);
    }
  }
  return { blocked: false };
}
