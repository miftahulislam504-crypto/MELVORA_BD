import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCsp, originOf, securityHeaders } from "./security-headers";

const none = { metaPixel: false, cloudflareAnalytics: false };
const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

test("originOf keeps only the origin and refuses anything that is not http(s)", () => {
  assert.equal(originOf("https://abc.supabase.co/rest/v1/"), "https://abc.supabase.co");
  assert.equal(originOf("http://127.0.0.1:54321"), "http://127.0.0.1:54321");
  assert.equal(originOf("javascript:alert(1)"), null);
  assert.equal(originOf("not a url"), null);
  assert.equal(originOf(undefined), null);
  assert.equal(originOf(""), null);
});

test("the base policy blocks plugins, base hijacking, foreign forms and framing, and allows no eval", () => {
  const csp = buildCsp(none);
  assert.match(csp, /(^|; )default-src 'self'(;|$)/);
  assert.equal(directive(csp, "object-src"), "object-src 'none'");
  assert.equal(directive(csp, "base-uri"), "base-uri 'self'");
  assert.equal(directive(csp, "form-action"), "form-action 'self'");
  assert.equal(directive(csp, "frame-ancestors"), "frame-ancestors 'self'");
  assert.ok(csp.includes("upgrade-insecure-requests"));
  assert.ok(!csp.includes("unsafe-eval"));
  assert.ok(!/\*/.test(csp), "no wildcard hosts");
});

test("a demo gallery origin may frame the site, and X-Frame-Options steps aside for it", () => {
  const opts = { ...none, frameAncestors: ["https://gallery.github.io/some/path", "javascript:alert(1)", "not a url"] };
  assert.equal(directive(buildCsp(opts), "frame-ancestors"), "frame-ancestors 'self' https://gallery.github.io");
  assert.ok(!securityHeaders(opts).some((h) => h.key === "X-Frame-Options"));
  assert.equal(directive(buildCsp(none), "frame-ancestors"), "frame-ancestors 'self'");
  assert.ok(securityHeaders(none).some((h) => h.key === "X-Frame-Options"));
});

test("without analytics switched on, no analytics host is allowed", () => {
  const csp = buildCsp({ ...none, supabaseUrl: "https://abc.supabase.co" });
  assert.ok(!csp.includes("facebook"));
  assert.ok(!csp.includes("cloudflareinsights"));
  assert.equal(directive(csp, "script-src"), "script-src 'self' 'unsafe-inline'");
});

test("the Supabase project is the only extra place the browser may call", () => {
  const csp = buildCsp({ ...none, supabaseUrl: "https://abc.supabase.co/" });
  assert.equal(directive(csp, "connect-src"), "connect-src 'self' https://abc.supabase.co");
  assert.equal(directive(buildCsp({ ...none, supabaseUrl: "garbage" }), "connect-src"), "connect-src 'self'");
  assert.equal(directive(buildCsp(none), "connect-src"), "connect-src 'self'");
});

test("the Meta Pixel and Cloudflare analytics hosts appear only when switched on", () => {
  const pixel = buildCsp({ ...none, metaPixel: true });
  assert.ok(directive(pixel, "script-src").includes("https://connect.facebook.net"));
  assert.ok(directive(pixel, "connect-src").includes("https://www.facebook.com"));
  assert.ok(!pixel.includes("cloudflareinsights"));
  const cf = buildCsp({ ...none, cloudflareAnalytics: true });
  assert.ok(directive(cf, "script-src").includes("https://static.cloudflareinsights.com"));
  assert.ok(directive(cf, "connect-src").includes("https://cloudflareinsights.com"));
  assert.ok(!cf.includes("facebook"));
});

test("pictures from any https host are allowed (supplier pictures when mirroring is off)", () => {
  assert.ok(directive(buildCsp(none), "img-src").includes("https:"));
});

test("the header list has what a security scan looks for", () => {
  const headers = Object.fromEntries(securityHeaders(none).map((h) => [h.key, h.value]));
  assert.ok(headers["Content-Security-Policy"]);
  assert.match(headers["Strict-Transport-Security"], /^max-age=\d{8,}$/);
  assert.ok(!headers["Strict-Transport-Security"].includes("includeSubDomains"), "a subdomain without https would break");
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["X-Frame-Options"], "SAMEORIGIN");
  assert.equal(headers["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.match(headers["Permissions-Policy"], /camera=\(\)/);
  assert.equal(headers["Cross-Origin-Opener-Policy"], "same-origin");
});
