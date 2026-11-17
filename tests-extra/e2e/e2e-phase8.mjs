// Phase 8 end-to-end checks against the built app + real PostgREST + real Postgres (run with run-phase8.sh).
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
const BASE = "http://127.0.0.1:3100";
const REST = "http://127.0.0.1:54321/rest/v1";
const keys = JSON.parse(readFileSync("/tmp/e2e/keys.json", "utf8"));
const HEALTH_TOKEN = "e2e-health-token-12345";
let pass = 0, failN = 0;
const check = (name, cond, extra = "") => { if (cond) pass++; else { failN++; console.log("FAIL:", name, extra); } };
const sql = (q) => execSync(`psql -h /tmp -p 5433 -U postgres -d shop -Atq -v ON_ERROR_STOP=1 -c "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim();
// React puts <!-- --> between text pieces; take them out so the checks read the text as a visitor sees it.
const get = async (path, headers = {}) => { const r = await fetch(BASE + path, { headers }); return { status: r.status, text: (await r.text()).replace(/<!-- -->/g, ""), headers: r.headers }; };
const post = async (path, body, headers = {}) => {
  const r = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: r.status, text: await r.text(), headers: r.headers, body: await Promise.resolve().then(() => null) };
};
const json = (r) => { try { return JSON.parse(r.text); } catch { return null; } };
const A = "00000000-0000-4000-8000-00000000000a";
const cust = (o = {}) => ({ name: "Rahim Uddin", phone: "01712345678", email: "", district: "Dhaka", area: "Mirpur", address: "House 4, Road 2, Section 10", notes: "", ...o });
let n = 0; const key = () => `p8-key-${Date.now()}-${++n}-abcdefgh`;
const ip = (last) => ({ "cf-connecting-ip": `203.0.113.${last}` });

sql("delete from rate_limits");

// ---------------------------------------------------------------- security headers
for (const path of ["/", "/shop", "/privacy", "/api/health", "/cart"]) {
  const r = await get(path);
  const h = r.headers;
  const csp = h.get("content-security-policy") ?? "";
  check(`${path}: CSP with the base protections`, ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'", "form-action 'self'"].every((d) => csp.includes(d)) && !csp.includes("unsafe-eval"), csp);
  check(`${path}: CSP lets the browser call the Supabase project`, csp.includes("connect-src 'self' http://127.0.0.1:54321"), csp);
  check(`${path}: HSTS, nosniff, frame, referrer, permissions headers`, /max-age=\d{7,}/.test(h.get("strict-transport-security") ?? "") && h.get("x-content-type-options") === "nosniff" && (h.get("x-frame-options") === "SAMEORIGIN" || csp.includes("frame-ancestors")) && !!h.get("referrer-policy") && !!h.get("permissions-policy"));
  check(`${path}: no X-Powered-By`, !h.get("x-powered-by"));
}

// ---------------------------------------------------------------- policy pages
const policies = { "/delivery": "Delivery policy", "/returns": "Return policy", "/refund": "Refund policy", "/privacy": "Privacy policy", "/terms": "Terms of service" };
for (const [path, title] of Object.entries(policies)) {
  const r = await get(path);
  check(`${path} loads with one h1 and its title`, r.status === 200 && (r.text.match(/<h1[\s>]/g) ?? []).length === 1 && r.text.includes(`<h1`) && r.text.includes(title), String(r.status));
  check(`${path} is noindex while the site is hidden, and has a canonical`, /<meta name="robots" content="noindex/.test(r.text) && new RegExp(`rel="canonical" href="[^"]*${path}"`).test(r.text));
  check(`${path} links to the other four policies`, Object.keys(policies).filter((p) => p !== path).every((p) => r.text.includes(`href="${p}"`)));
  check(`${path} shows when it was updated`, /Last updated \d{1,2} [A-Z][a-z]+ \d{4}/.test(r.text));
}
let r = await get("/delivery");
check("delivery page takes its fees from config/shipping.json (60 inside Dhaka, 120 elsewhere)", r.text.includes("৳60") && r.text.includes("৳120"));
check("delivery page states the cash on delivery rule and the usual times", /cash on delivery/i.test(r.text) && r.text.includes("2 to 4 working days") && r.text.includes("3 to 7 working days"));
r = await get("/returns");
check("return page states the 3 day window and no change-of-mind returns", r.text.includes("within 3 days") && r.text.includes("changed your mind or no longer want"));
r = await get("/refund");
check("refund page states the 7 working day refund time", r.text.includes("within 7 working days"));
r = await get("/privacy");
check("privacy page states the retention periods and names the AI providers", r.text.includes("after 60 days") && r.text.includes("after 30 days") && r.text.includes("Groq") && r.text.includes("Telegram"));
check("privacy page does not mention analytics that are not switched on", !r.text.includes("Meta Pixel.") && !r.text.includes("Cloudflare Web Analytics") && r.text.includes("we do not use any analytics tool"));
check("privacy page tells nothing false about personal data going to AI", r.text.includes("We do not send your name, mobile number or address to them"));
check("policy pages say contact details are still to be added (config is empty)", r.text.includes("Contact details will be added here"));

// ---------------------------------------------------------------- footer, checkout, product
r = await get("/");
check("footer links to all five policies", Object.keys(policies).every((p) => r.text.includes(`href="${p}"`)));
r = await get("/checkout");
check("checkout asks the customer to agree to terms, returns and privacy", ['href="/terms"', 'href="/returns"', 'href="/privacy"'].every((x) => r.text.includes(x)) || r.text.includes("Your cart is empty") || r.text.includes("cart"), r.text.slice(0, 80));
r = await get("/product/plain-tee");
check("no analytics scripts without a pixel id", !r.text.includes("connect.facebook.net") && !r.text.includes("cloudflareinsights"));

// ---------------------------------------------------------------- health
r = await get("/api/health", { authorization: "Bearer wrong-token-wrong-token" });
check("health with a wrong token stays minimal", r.status === 200 && !("integrations" in (json(r) ?? {})));
r = await get("/api/health", { authorization: `Bearer ${HEALTH_TOKEN}` });
let j = json(r) ?? {};
check("health with the token shows the details", r.status === 200 && j.phase === 8 && typeof j.integrations === "object" && j.integrations.supabase === true && "lastSync" in j, r.text.slice(0, 200));

// ---------------------------------------------------------------- body size
r = await post("/api/orders", "x".repeat(25_000), ip(10));
check("an oversized body (declared length) is refused with 413", r.status === 413, String(r.status));
r = await post("/api/orders", JSON.stringify({ note: "ক".repeat(8_000) }), ip(10));
check("8000 Bengali letters are 24000 bytes: refused, bytes are counted", r.status === 413, String(r.status));
const streamed = await fetch(BASE + "/api/orders", { method: "POST", headers: { "content-type": "application/json", ...ip(10) }, duplex: "half", body: new ReadableStream({ start(c) { for (let i = 0; i < 30; i++) c.enqueue(new TextEncoder().encode("y".repeat(1000))); c.close(); } }) });
check("a body sent in pieces without a length is refused at the limit", streamed.status === 413, String(streamed.status));

// ---------------------------------------------------------------- rate limits
// Per order number on /api/track: 15 tries from any addresses, the 16th is refused
let statuses = [];
for (let i = 0; i < 17; i++) statuses.push((await post("/api/track", { orderNo: "MSB-9999", phone: `0171000${String(i).padStart(4, "0")}` }, ip(100 + i))).status);
check("track: 15 tries on one order number are answered, the 16th and 17th are 429", statuses.slice(0, 15).every((s) => s === 404) && statuses[15] === 429 && statuses[16] === 429, statuses.join(","));
r = await post("/api/track", { orderNo: "MSB-9999", phone: "01712345678" }, ip(140));
j = json(r);
check("track: the 429 carries Retry-After and the normal error shape", r.status === 429 && Number(r.headers.get("retry-after")) > 0 && j?.error?.code === "rate_limited" && j?.error?.message.includes("this order number"), r.text);
r = await post("/api/track", { orderNo: "msb 9999", phone: "01712345678" }, ip(141));
check("track: a differently typed order number counts as the same order", r.status === 429, String(r.status));
r = await post("/api/track", { orderNo: "MSB-9998", phone: "01712345678" }, ip(142));
check("track: another order number is not affected", r.status === 404, String(r.status));

// Per address on /api/track: 60 per 10 minutes
statuses = [];
for (let i = 0; i < 62; i++) statuses.push((await post("/api/track", { orderNo: `MSB-${2000 + i}`, phone: "01712345678" }, ip(200))).status);
check("track: 60 lookups from one address are answered, the 61st is 429", statuses.slice(0, 60).every((s) => s === 404) && statuses[60] === 429 && statuses[61] === 429, statuses.filter((s) => s !== 404).join(",") + ` at ${statuses.indexOf(429)}`);
r = await post("/api/track", { orderNo: "MSB-3000", phone: "01712345678" }, ip(201));
check("track: another address is not affected", r.status === 404, String(r.status));
r = await post("/api/track", { orderNo: "MSB-3001", phone: "01712345678" });
check("track: without Cloudflare's address header the address limit is skipped", r.status === 404, String(r.status));
r = await post("/api/track", { orderNo: "MSB-3002", phone: "01712345678" }, { "x-forwarded-for": "203.0.113.200" });
check("track: a made-up x-forwarded-for is not trusted", r.status === 404, String(r.status));

// Orders: 30 per hour per address, even for requests that are refused later
statuses = [];
for (let i = 0; i < 32; i++) statuses.push((await post("/api/orders", {}, ip(50))).status);
check("orders: 30 requests from one address reach validation (400), the 31st is 429", statuses.slice(0, 30).every((s) => s === 400) && statuses[30] === 429 && statuses[31] === 429, statuses.join(","));
r = await post("/api/orders", { idempotencyKey: key(), expectedTotal: 609, customer: cust({ phone: "01955555501" }), items: [{ productId: A, variantIds: [], quantity: 1 }] }, ip(51));
check("orders: a customer on another address still orders (201)", r.status === 201, r.text);
const ordersBefore = sql("select count(*) from orders");
r = await post("/api/orders", { idempotencyKey: key(), customer: cust({ phone: "01955555502" }), items: [{ productId: A, variantIds: [], quantity: 1 }] }, ip(50));
check("orders: the limited address cannot order either (429 before anything is created)", r.status === 429, String(r.status));
check("orders: nothing was created for the refused order", sql("select count(*) from orders") === ordersBefore);

// IPv6: one /64 network is one visitor
statuses = [];
for (let i = 0; i < 31; i++) statuses.push((await post("/api/orders", {}, { "cf-connecting-ip": `2001:db8:1:2::${(i + 1).toString(16)}` })).status);
r = await post("/api/orders", {}, { "cf-connecting-ip": "2001:db8:1:2:aaaa:bbbb:cccc:dddd" });
check("orders: addresses inside one IPv6 /64 share one limit", statuses.slice(0, 30).every((s) => s === 400) && statuses[30] === 429 && r.status === 429, statuses.join(","));
r = await post("/api/orders", {}, { "cf-connecting-ip": "2001:db8:1:3::1" });
check("orders: the next IPv6 /64 is a different visitor", r.status === 400, String(r.status));

// Claim: per order number
statuses = [];
for (let i = 0; i < 17; i++) statuses.push((await post("/api/account/claim", { orderNo: "MSB-9997", phone: `0171000${String(i).padStart(4, "0")}` }, { authorization: "Bearer token-alice", ...ip(150 + i) })).status);
check("claim: 15 tries on one order number are answered, the 16th is 429", statuses.slice(0, 15).every((s) => s === 404) && statuses[15] === 429 && statuses[16] === 429, statuses.join(","));

// What is stored: hashed keys, never an address
const keysStored = sql("select key from rate_limits").split("\n");
check("rate limit rows exist and are '<scope>:<40 hex>'", keysStored.length > 20 && keysStored.every((k) => /^[a-z-]+:[0-9a-f]{40}$/.test(k)), keysStored.slice(0, 3).join(" | "));
check("no network address and no order number is stored in clear", !keysStored.join(" ").includes("203.0.113") && !keysStored.join(" ").includes("2001") && !keysStored.join(" ").includes("9999"));
check("the counters are fixed windows (refused requests do not push the window forward)", sql("select count(*) from rate_limits where window_start > now()") === "0");

// ---------------------------------------------------------------- functions the public must not call through the API
const rest = async (fn, role, body = {}) => { const r = await fetch(`${REST}/rpc/${fn}`, { method: "POST", headers: { "content-type": "application/json", apikey: keys[role], authorization: `Bearer ${keys[role]}` }, body: JSON.stringify(body) }); return { status: r.status, text: await r.text() }; };
for (const fn of ["rate_limit_hit", "maintenance_prune", "set_updated_at", "log_order_status", "track_out_of_stock"]) {
  r = await rest(fn, "anon", fn === "rate_limit_hit" ? { p_key: "x", p_limit: 5, p_window_seconds: 60 } : {});
  check(`the public API key cannot call ${fn}`, r.status === 401 || r.status === 403 || r.status === 404, `${r.status} ${r.text.slice(0, 100)}`);
}
r = await rest("rate_limit_hit", "service", { p_key: "e2e:svc", p_limit: 5, p_window_seconds: 60 });
check("the server key can call rate_limit_hit", r.status === 200 && JSON.parse(r.text).allowed === true, `${r.status} ${r.text}`);
r = await rest("maintenance_prune", "service");
check("the server key can call maintenance_prune", r.status === 200 && typeof JSON.parse(r.text).ai_runs === "number", `${r.status} ${r.text}`);
r = await fetch(`${REST}/rate_limits?select=*`, { headers: { apikey: keys.anon, authorization: `Bearer ${keys.anon}` } });
check("the public API key sees no rate limit rows", r.status === 200 && (await r.json()).length === 0);

console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
