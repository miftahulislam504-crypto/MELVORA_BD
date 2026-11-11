import assert from "node:assert/strict";
import { test } from "node:test";
import { checkHeaders, checkHtml } from "./page-checks";

const good = `<!DOCTYPE html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"/><title>Plain Tee | MIx Shop BD</title>
<meta name="description" content="A soft plain cotton tee in four colours, cash on delivery across Bangladesh."/>
<meta name="robots" content="noindex, nofollow"/><link rel="canonical" href="https://shop.example/product/plain-tee"/>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Tee &amp; more"}</script></head>
<body><h1>Plain Tee</h1><img src="/a.webp" alt="Plain tee" width="600" height="600"/><img src="/b.webp" alt="" data-nimg="fill"/>
<a href="https://x.example" target="_blank" rel="noopener noreferrer">x</a></body></html>`;

const run = (html: string, over: Partial<Parameters<typeof checkHtml>[1]> = {}) => checkHtml(html, { path: "/product/plain-tee", expectIndexable: false, ...over });
const messages = (issues: ReturnType<typeof run>) => issues.map((i) => `${i.level}: ${i.message}`);

test("a good page has no issues", () => assert.deepEqual(run(good), []));

test("the same page is wrong once the site is meant to be indexed", () => {
  assert.match(messages(run(good, { expectIndexable: true })).join("\n"), /says noindex but the site is meant to be indexed/);
  assert.deepEqual(run(good, { expectIndexable: true, utility: true }), [], "a utility page may stay noindex");
  assert.match(messages(run(good.replace('<meta name="robots" content="noindex, nofollow"/>', ""))).join("\n"), /no noindex/);
});

test("it finds the missing basics", () => {
  const bad = run("<html><head></head><body><h1>a</h1><h1>b</h1></body></html>");
  const text = messages(bad).join("\n");
  for (const part of ["no lang attribute", "no viewport", "no <title>", "no meta description", "2 <h1>", "no canonical"]) assert.ok(text.includes(part), part);
  assert.ok(bad.every((i) => i.where === "/product/plain-tee"));
});

test("images need alt and size, unless they fill their box", () => {
  const text = messages(run(good.replace("</body>", '<img src="/c.webp" width="1" height="1"/><img src="/d.webp" alt="d"/></body>'))).join("\n");
  assert.match(text, /no alt attribute: \/c\.webp/);
  assert.match(text, /no width and height.*\/d\.webp/);
  assert.ok(!text.includes("/b.webp"));
});

test("links, insecure resources and broken structured data are caught", () => {
  const text = messages(run(good.replace("</body>", '<a href="https://y.example" target="_blank">y</a><img src="http://cdn.example/z.jpg" alt="z" width="1" height="1"/><script type="application/ld+json">{oops</script></body>'))).join("\n");
  assert.match(text, /new tab without rel="noopener": https:\/\/y\.example/);
  assert.match(text, /insecure \(http\) resource: http:\/\/cdn\.example/);
  assert.match(text, /JSON-LD.*not valid JSON/);
  assert.deepEqual(run(good.replace("</body>", '<img src="http://localhost:3100/a.jpg" alt="a" width="1" height="1"/></body>')), []);
});

test("long titles and descriptions are only warnings", () => {
  const long = good.replace("Plain Tee | MIx Shop BD", "x".repeat(80)).replace(/content="A soft[^"]*"/, 'content="short"');
  const issues = run(long);
  assert.deepEqual(issues.map((i) => i.level), ["warn", "warn"]);
});

const secure = new Headers({
  "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=()",
});

test("a response with every security header passes", () => assert.deepEqual(checkHeaders(secure, "/", { https: true }), []));

test("missing or weak headers are reported", () => {
  const empty = checkHeaders(new Headers(), "/", { https: true }).map((i) => i.message).join("\n");
  for (const part of ["Content-Security-Policy", "Strict-Transport-Security", "nosniff", "Referrer-Policy"]) assert.ok(empty.includes(part), part);
  const weak = new Headers(secure);
  weak.set("content-security-policy", "default-src 'self'; script-src 'unsafe-eval'");
  weak.set("x-powered-by", "Next.js");
  const text = checkHeaders(weak, "/", { https: true }).map((i) => `${i.level}: ${i.message}`).join("\n");
  assert.match(text, /lacks object-src 'none'/);
  assert.match(text, /allows unsafe-eval/);
  assert.match(text, /warn: the X-Powered-By/);
  assert.equal(checkHeaders(new Headers(secure), "/", { https: false }).length, 0);
  const noHsts = new Headers(secure);
  noHsts.delete("strict-transport-security");
  assert.equal(checkHeaders(noHsts, "/", { https: false }).length, 0, "local http has no HSTS");
  assert.equal(checkHeaders(noHsts, "/", { https: true }).length, 1);
});
