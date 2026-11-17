/**
 * Security headers sent with every response (wired in next.config.ts).
 *
 * The Content-Security-Policy is deliberately not the strictest possible: Next.js writes small inline scripts into every page,
 * so scripts must allow 'unsafe-inline' (a nonce setup needs middleware that could not be tested on the Cloudflare Worker here).
 * What the policy does enforce: no plugins, no <base> hijacking, forms only post to this site, no framing by other sites
 * (except the demo gallery origins passed in as frameAncestors),
 * and network calls (fetch) only to this site, your Supabase project and the analytics hosts that are switched on.
 *
 * If a new feature is blocked after launch, the browser console says "Refused to ... because it violates the Content Security
 * Policy" and names the host: add it to the matching list below.
 */

export interface HeaderOptions {
  /** NEXT_PUBLIC_SUPABASE_URL: the browser talks to it for sign-in. */
  supabaseUrl?: string;
  /** A Meta Pixel id is set. */
  metaPixel: boolean;
  /** A Cloudflare Web Analytics token is set. */
  cloudflareAnalytics: boolean;
  /** Extra origins allowed to show this site in an iframe (for example a demo gallery). Empty means this site only. */
  frameAncestors?: string[];
}

export const META_PIXEL_SCRIPT_HOST = "https://connect.facebook.net";
export const META_PIXEL_BEACON_HOST = "https://www.facebook.com";
export const CF_ANALYTICS_SCRIPT_HOST = "https://static.cloudflareinsights.com";
export const CF_ANALYTICS_BEACON_HOST = "https://cloudflareinsights.com";

/** The origin (scheme + host + port) of a URL, or null when it is missing or not http(s). */
export function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

export function buildCsp(options: HeaderOptions): string {
  const supabase = originOf(options.supabaseUrl);
  const scriptHosts = [options.metaPixel ? META_PIXEL_SCRIPT_HOST : null, options.cloudflareAnalytics ? CF_ANALYTICS_SCRIPT_HOST : null];
  const connectHosts = [
    supabase,
    options.metaPixel ? META_PIXEL_SCRIPT_HOST : null,
    options.metaPixel ? META_PIXEL_BEACON_HOST : null,
    options.cloudflareAnalytics ? CF_ANALYTICS_BEACON_HOST : null,
  ];
  const list = (...hosts: (string | null)[]) => hosts.filter((h): h is string => Boolean(h)).join(" ");
  const ancestors = (options.frameAncestors ?? []).map(originOf);

  const directives = [
    "default-src 'self'",
    `script-src ${list("'self'", "'unsafe-inline'", ...scriptHosts)}`,
    "style-src 'self' 'unsafe-inline'",
    // Product pictures come from Supabase Storage, or from the supplier when mirroring is off, and the Pixel loads a 1x1 image.
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${list("'self'", ...connectHosts)}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${list("'self'", ...ancestors)}`,
    "upgrade-insecure-requests",
  ];
  return directives.join("; ");
}

export function securityHeaders(options: HeaderOptions): { key: string; value: string }[] {
  // X-Frame-Options cannot name another site, so it is left out when a gallery is allowed; frame-ancestors covers framing.
  const gallery = (options.frameAncestors ?? []).some((o) => originOf(o));
  return [
    { key: "Content-Security-Policy", value: buildCsp(options) },
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    ...(gallery ? [] : [{ key: "X-Frame-Options", value: "SAMEORIGIN" }]),
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
}
