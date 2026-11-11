/**
 * Quality checks on a page's HTML and headers: the things Lighthouse, search engines and security scanners look for that can be
 * checked without a browser. Pure functions (no network), used by launch:check against the live site and in tests.
 */

export interface Issue {
  level: "fail" | "warn";
  where: string;
  message: string;
}

const attr = (tag: string, name: string): string | null => {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : null;
};
const hasAttr = (tag: string, name: string) => new RegExp(`\\s${name}(\\s|=|>|/)`, "i").test(tag);
const tags = (html: string, name: string): string[] => html.match(new RegExp(`<${name}(?:\\s[^>]*)?>`, "gi")) ?? [];
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export interface PageOptions {
  /** Path being checked, e.g. "/product/plain-tee". Used in messages and to relax rules for the admin area. */
  path: string;
  /** Whether the site is meant to be found by search engines right now. */
  expectIndexable: boolean;
  /** Pages whose job is not to rank (cart, checkout, tracking, account, 404) may be noindex or lack a long description. */
  utility?: boolean;
}

export function checkHtml(html: string, options: PageOptions): Issue[] {
  const where = options.path;
  const issues: Issue[] = [];
  const fail = (message: string) => issues.push({ level: "fail", where, message });
  const warn = (message: string) => issues.push({ level: "warn", where, message });

  if (!/<html[^>]*\slang\s*=\s*["']?[a-z]{2}/i.test(html)) fail("the <html> tag has no lang attribute");
  if (!tags(html, "meta").some((t) => attr(t, "name")?.toLowerCase() === "viewport")) fail("there is no viewport meta tag");

  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim();
  if (!title) fail("the page has no <title>");
  else if (title.length > 70) warn(`the title is ${title.length} characters (search results cut it near 60)`);

  const description = tags(html, "meta").map((t) => (attr(t, "name")?.toLowerCase() === "description" ? attr(t, "content") : null)).find((v) => v !== null && v !== undefined);
  if (!description) (options.utility ? warn : fail)("there is no meta description");
  else if (!options.utility && (description.length < 40 || description.length > 175)) warn(`the meta description is ${description.length} characters (aim for 50 to 160)`);

  const h1 = (html.match(/<h1[\s>]/gi) ?? []).length;
  if (h1 !== 1) fail(`the page has ${h1} <h1> headings (it should have exactly one)`);

  const links = tags(html, "link");
  const canonical = links.find((t) => attr(t, "rel")?.toLowerCase() === "canonical");
  if (!canonical && !options.utility) fail("there is no canonical link");

  const robots = tags(html, "meta").map((t) => (attr(t, "name")?.toLowerCase() === "robots" ? (attr(t, "content") ?? "") : null)).find((v) => v !== null && v !== undefined) ?? "";
  const noindex = /noindex/i.test(robots);
  if (options.expectIndexable && noindex && !options.utility) fail("the page says noindex but the site is meant to be indexed");
  if (!options.expectIndexable && !noindex) fail("the site is not meant to be indexed yet but this page has no noindex");

  for (const tag of tags(html, "img")) {
    const name = (attr(tag, "src") ?? "").slice(0, 60) || "(no src)";
    if (!hasAttr(tag, "alt")) fail(`an image has no alt attribute: ${name}`);
    const fills = /data-nimg\s*=\s*["']?fill/i.test(tag);
    if (!fills && !(attr(tag, "width") && attr(tag, "height"))) fail(`an image has no width and height (causes layout shift): ${name}`);
  }

  for (const tag of tags(html, "a")) {
    if (/^_blank$/i.test(attr(tag, "target") ?? "") && !/noopener/i.test(attr(tag, "rel") ?? "")) fail(`a link opens a new tab without rel="noopener": ${(attr(tag, "href") ?? "").slice(0, 60)}`);
  }

  for (const tag of [...tags(html, "script"), ...tags(html, "img"), ...tags(html, "link"), ...tags(html, "iframe"), ...tags(html, "source")]) {
    const url = attr(tag, "src") ?? (/^<link/i.test(tag) ? attr(tag, "href") : null);
    if (url && /^http:\/\/(?!localhost|127\.0\.0\.1)/i.test(url)) fail(`insecure (http) resource: ${url.slice(0, 80)}`);
  }

  const ld = [...html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const block of ld) {
    try {
      JSON.parse(decode(block[1]));
    } catch {
      fail("a JSON-LD (structured data) block is not valid JSON");
    }
  }

  if (/\s(?:onclick|onerror|onload)\s*=/i.test(html)) warn("the page has inline event handlers (they would block a stricter security policy)");
  return issues;
}

/** The headers every response should carry (see src/lib/security-headers.ts). */
export function checkHeaders(headers: Headers, where: string, options: { https: boolean }): Issue[] {
  const issues: Issue[] = [];
  const fail = (message: string) => issues.push({ level: "fail", where, message });
  const warn = (message: string) => issues.push({ level: "warn", where, message });

  const csp = headers.get("content-security-policy") ?? "";
  if (!csp) fail("no Content-Security-Policy header");
  else {
    for (const need of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'", "form-action 'self'"]) if (!csp.includes(need)) fail(`the Content-Security-Policy lacks ${need}`);
    if (csp.includes("unsafe-eval")) fail("the Content-Security-Policy allows unsafe-eval");
  }
  if (options.https && !/max-age=\d{7,}/.test(headers.get("strict-transport-security") ?? "")) fail("no Strict-Transport-Security header with a long max-age");
  if ((headers.get("x-content-type-options") ?? "").toLowerCase() !== "nosniff") fail("X-Content-Type-Options is not nosniff");
  if (!headers.get("x-frame-options") && !csp.includes("frame-ancestors")) fail("the page can be put in a frame by any site");
  if (!headers.get("referrer-policy")) fail("no Referrer-Policy header");
  if (!headers.get("permissions-policy")) warn("no Permissions-Policy header");
  if (headers.get("x-powered-by")) warn("the X-Powered-By header tells visitors what the site runs on");
  return issues;
}

/** Two-tone text must reach 4.5:1 (WCAG AA for normal text). */
export function contrastRatio(foreground: string, background: string): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex);
    if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
    const n = Number.parseInt(m[1], 16);
    return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  };
  const [a, b] = [luminance(foreground), luminance(background)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}
