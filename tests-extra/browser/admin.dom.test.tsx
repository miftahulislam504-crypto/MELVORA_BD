import { location_ } from "./setup";
import { auth } from "./admin-stubs";
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AdminShell from "../../src/components/AdminShell";
import AdminDashboard from "../../src/components/AdminDashboard";
import AdminOrders from "../../src/components/AdminOrders";
import AdminOrderDetail from "../../src/components/AdminOrderDetail";
import AdminQueue from "../../src/components/AdminQueue";
import AdminProducts from "../../src/components/AdminProducts";
import AdminSettings from "../../src/components/AdminSettings";
import AdminAi from "../../src/components/AdminAi";
import AdminSocial from "../../src/components/AdminSocial";

interface Call { method: string; url: string; body: any; auth: string | null }
let calls: Call[] = [];
let routes: ((method: string, url: string, body: any) => { status: number; body: unknown } | null)[] = [];
const copied: string[] = [];

globalThis.fetch = (async (url: string, init?: RequestInit) => {
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const headers = (init?.headers ?? {}) as Record<string, string>;
  calls.push({ method, url, body, auth: headers.Authorization ?? null });
  for (const route of routes) {
    const hit = route(method, url, body);
    if (hit) return new Response(JSON.stringify(hit.body), { status: hit.status, headers: { "content-type": "application/json" } });
  }
  return new Response(JSON.stringify({ ok: false, error: { code: "not_found", message: "no route" } }), { status: 404 });
}) as typeof fetch;

const on = (method: string, prefix: string, respond: (body: any, url: string) => { status: number; body: unknown }) => {
  routes.unshift((m, u, b) => (m === method && u.startsWith(prefix) ? respond(b, u) : null));
};
const ok = (extra: Record<string, unknown>) => ({ status: 200, body: { ok: true, ...extra } });
const patches = () => calls.filter((c) => c.method === "PATCH");

Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => { copied.push(t); } }, configurable: true });

beforeEach(() => { calls = []; routes = []; copied.length = 0; auth.token = "token-alice"; auth.email = "alice@example.com"; auth.signedOut = 0; location_.path = "/admin"; });
afterEach(cleanup);

const order = (over: Record<string, unknown> = {}) => ({
  orderNo: "MSB-1001", status: "pending", createdAt: "2026-11-07T10:00:00Z", updatedAt: "2026-11-07T10:00:00Z",
  customer: { name: "Rahim Uddin", phone: "01712345678", email: null }, address: { division: "Dhaka", district: "Dhaka", area: "Mirpur", addressLine: "House 4, Road 2" },
  customerNote: "Call first", adminNote: null, paymentMethod: "cod", paymentStatus: "unpaid", subtotal: 1647, shippingFee: 60, discount: 0, total: 1707, fulfillmentCost: null, supplierOrderRef: null, trackingCode: null,
  items: [{ name: "Sneaker", variantLabel: "Size: 42", quantity: 1, unitPrice: 1299, unitCost: 900, thumbnailUrl: null, product: { slug: "sneaker", supplierProductId: 55, productCode: "SN-1", inStock: true, discontinued: false, visible: true, costPrice: 900 }, variants: [{ supplierVariantId: 7, supplierAttributeId: 2, optionName: "Size", optionValue: "42", inStock: true }] },
          { name: "Plain Tee", variantLabel: null, quantity: 1, unitPrice: 348, unitCost: 250, thumbnailUrl: null, product: { slug: "tee", supplierProductId: 12, productCode: null, inStock: false, discontinued: false, visible: true, costPrice: 250 }, variants: [] }],
  events: [{ status: "pending", note: null, at: "2026-11-07T10:00:00Z" }], margin: 497, marginIncomplete: false, ...over,
});

test("shell: an admin sees the menu and the screen; a request carries the token", async () => {
  on("GET", "/api/admin/me", () => ok({ email: "alice@example.com" }));
  render(<AdminShell><p>inside</p></AdminShell>);
  await screen.findByText("inside");
  for (const name of ["Dashboard", "Orders", "Supplier queue", "Products", "Social", "AI", "Settings"]) assert.ok(screen.getByRole("link", { name }));
  assert.equal(calls[0].auth, "Bearer token-alice");
  fireEvent.click(screen.getByText("Sign out"));
  await screen.findByText("Sign in with your admin account.");
  assert.equal(auth.signedOut, 1);
});

test("shell: nobody gets past the gate without being an admin (and no screen is rendered for them)", async () => {
  on("GET", "/api/admin/me", () => ({ status: 403, body: { ok: false, error: { code: "forbidden", message: "no" } } }));
  auth.email = "o'brien@example.com";
  render(<AdminShell><p>secret screen</p></AdminShell>);
  await screen.findByText("Not an admin");
  assert.ok(!screen.queryByText("secret screen"));
  assert.match(document.querySelector("pre")?.textContent ?? "", /where email = 'o''brien@example.com';/);
  cleanup();

  routes = []; on("GET", "/api/admin/me", () => ({ status: 401, body: { ok: false, error: { code: "unauthorized", message: "no" } } }));
  location_.path = "/admin/orders/MSB-1001";
  render(<AdminShell><p>secret screen</p></AdminShell>);
  const link = await screen.findByText("Sign in");
  assert.equal(link.getAttribute("href"), "/account/login?next=%2Fadmin%2Forders%2FMSB-1001");
  assert.ok(!screen.queryByText("secret screen"));
  cleanup();

  routes = []; on("GET", "/api/admin/me", () => ({ status: 503, body: { ok: false, error: { code: "setup_needed", message: "x" } } }));
  render(<AdminShell><p>secret screen</p></AdminShell>);
  await screen.findByText("Admin is not set up yet");
});

test("order screen: confirm with a message to the customer, then the next actions appear", async () => {
  on("GET", "/api/admin/orders/MSB-1001", () => ok({ order: order() }));
  on("PATCH", "/api/admin/orders/MSB-1001", (b) => ok({ order: order({ status: b.status, events: [{ status: "pending", note: null, at: "2026-11-07T10:00:00Z" }, { status: b.status, note: b.eventNote ?? null, at: "2026-11-07T11:00:00Z" }] }) }));
  render(<AdminOrderDetail orderNo="MSB-1001" />);
  await screen.findByText("Customer");
  assert.ok(screen.getByText(/Plain Tee: out of stock now/), "warns about the out-of-stock item before ordering");
  assert.ok(screen.getByText("Confirm order") && screen.getByText("Cancel order"));
  assert.ok(!screen.queryByText("Mark shipped"), "only the allowed moves are offered");

  fireEvent.click(screen.getByText("Confirm order"));
  fireEvent.change(screen.getByLabelText(/Message to the customer/), { target: { value: "We called you" } });
  fireEvent.click(within(screen.getByLabelText(/Message to the customer/).closest("form")!).getByRole("button", { name: "Confirm order" }));
  await waitFor(() => assert.equal(patches().length, 1));
  assert.deepEqual(patches()[0].body, { status: "confirmed", eventNote: "We called you" });
  await screen.findByText("Mark sent to supplier");
  assert.ok(!screen.queryByText("Confirm order"));
});

test("order screen: sending to the supplier takes the reference and the cost; cancelling asks first", async () => {
  on("GET", "/api/admin/orders/MSB-1001", () => ok({ order: order({ status: "confirmed" }) }));
  on("PATCH", "/api/admin/orders/MSB-1001", (b) => ok({ order: order({ status: b.status, supplierOrderRef: b.supplierOrderRef, fulfillmentCost: b.fulfillmentCost }) }));
  render(<AdminOrderDetail orderNo="MSB-1001" />);
  await screen.findByText("Mark sent to supplier");
  fireEvent.click(screen.getByText("Cancel order"));
  assert.ok(screen.getByText(/are you sure/));
  fireEvent.click(screen.getByText("Back"));
  fireEvent.click(screen.getByText("Mark sent to supplier"));
  const refField = document.getElementById("mv-ref")!, costField = document.getElementById("mv-cost")!;
  const send = () => fireEvent.click(within(refField.closest("form")!).getByRole("button", { name: "Mark sent to supplier" }));
  fireEvent.change(refField, { target: { value: " SUP-77 " } });
  fireEvent.change(costField, { target: { value: "-5" } });
  send();
  await screen.findByText("Enter the cost as a number, or leave it empty.");
  assert.equal(patches().length, 0, "a bad cost is stopped before anything is sent");
  fireEvent.change(costField, { target: { value: "70" } });
  send();
  await waitFor(() => assert.equal(patches().length, 1));
  assert.deepEqual(patches()[0].body, { status: "sent_to_supplier", supplierOrderRef: "SUP-77", fulfillmentCost: 70 });
  await screen.findByText("Mark shipped");
});

test("order screen: the supplier sheet copies, and a refused change shows the reason", async () => {
  on("GET", "/api/admin/orders/MSB-1001", () => ok({ order: order({ status: "confirmed" }) }));
  on("PATCH", "/api/admin/orders/MSB-1001", () => ({ status: 409, body: { ok: false, error: { code: "bad_transition", message: "This order cannot go from “New” to “Shipped”." } } }));
  render(<AdminOrderDetail orderNo="MSB-1001" />);
  await screen.findByText("Supplier order sheet");
  fireEvent.click(screen.getByText("Copy all"));
  await screen.findByText("Copied");
  assert.ok(copied[0].includes("Phone: 01712345678") && copied[0].includes("Product ID 55") && copied[0].includes("Cash to collect: ৳1,707"), copied[0]);
  fireEvent.click(screen.getAllByText("Copy")[0]);
  await waitFor(() => assert.equal(copied.length, 2));
  assert.equal(copied[1], "Rahim Uddin");

  fireEvent.change(screen.getByLabelText(/Internal note/), { target: { value: "VIP" } });
  fireEvent.click(screen.getByText("Save details"));
  await screen.findByText(/cannot go from/);
  assert.deepEqual(Object.keys(patches()[0].body).sort(), ["adminNote", "fulfillmentCost", "paymentStatus", "supplierOrderRef", "trackingCode"]);
});

test("order screen: an unknown order says so", async () => {
  on("GET", "/api/admin/orders/", () => ({ status: 404, body: { ok: false, error: { code: "not_found", message: "That order was not found." } } }));
  render(<AdminOrderDetail orderNo="garbage" />);
  await screen.findByText("That order was not found.");
});

test("queue: copy the details, mark one sent, and it leaves the list", async () => {
  on("GET", "/api/admin/queue", () => ok({ orders: [order({ status: "confirmed" }), order({ orderNo: "MSB-1002", status: "confirmed", customer: { name: "Karim", phone: "01722222222", email: null } })] }));
  on("PATCH", "/api/admin/orders/MSB-1001", () => ok({ order: order({ status: "sent_to_supplier" }) }));
  render(<AdminQueue />);
  await screen.findByText("MSB-1002");
  const card = screen.getByText("MSB-1001").closest("li")!;
  fireEvent.change(within(card).getByLabelText(/Supplier order number/), { target: { value: "SUP-9" } });
  fireEvent.click(within(card).getByText("Mark sent to supplier"));
  await waitFor(() => assert.ok(!screen.queryByText("MSB-1001")));
  assert.ok(screen.getByText("MSB-1002"));
  assert.deepEqual(patches()[0].body, { status: "sent_to_supplier", supplierOrderRef: "SUP-9" });
});

test("queue: empty", async () => {
  on("GET", "/api/admin/queue", () => ok({ orders: [] }));
  render(<AdminQueue />);
  await screen.findByText(/Nothing waiting/);
});

test("inbox: rows with warnings, filters and search ask the server", async () => {
  const row = (o: string, extra = {}) => ({ orderNo: o, status: "pending", createdAt: "2026-11-07T10:00:00Z", customerName: "Rahim", phone: "01712345678", district: "Dhaka", area: "Mirpur", total: 1707, itemCount: 2, paymentStatus: "unpaid", delayedHours: null, unavailable: false, ...extra });
  on("GET", "/api/admin/orders", (_b, url) => ok({ items: url.includes("q=Karim") ? [row("MSB-1002")] : [row("MSB-1001", { delayedHours: 14.2, unavailable: true })], total: 1, page: 1, pageSize: 20 }));
  render(<AdminOrders initialFilter="new" />);
  await screen.findByText("MSB-1001");
  assert.ok(screen.getByText("Waiting 14 h") && screen.getByText("Item out of stock"));
  assert.match(calls[0].url, /filter=new&page=1/);
  fireEvent.click(screen.getByText("To send"));
  await waitFor(() => assert.ok(calls.some((c) => /filter=confirmed/.test(c.url))));
  fireEvent.change(screen.getByLabelText("Search orders"), { target: { value: "Karim" } });
  fireEvent.submit(screen.getByRole("search"));
  await screen.findByText("MSB-1002");
  assert.ok(calls.at(-1)!.url.includes("q=Karim"));
});

test("products: hide and feature from the list", async () => {
  const product = (o = {}) => ({ id: "11111111-1111-4111-8111-111111111111", slug: "tee", name: "Plain Tee", productCode: "TEE-1", thumbnailUrl: null, costPrice: 400, sellingPrice: 549, inStock: false, isVisible: true, isFeatured: false, isDiscontinued: false, hiddenReason: null, outOfStockSince: new Date(Date.now() - 3 * 86_400_000 - 3_600_000).toISOString(), lastSyncedAt: null, ...o });
  on("GET", "/api/admin/products", () => ok({ items: [product()], total: 1, page: 1, pageSize: 30 }));
  on("PATCH", "/api/admin/products/", (b) => ok({ product: product({ isVisible: b.isVisible ?? true, isFeatured: b.isFeatured ?? false, hiddenReason: b.isVisible === false ? "manual" : null }) }));
  render(<AdminProducts initialFilter="all" />);
  await screen.findByText("Plain Tee");
  assert.ok(screen.getByText(/Out of stock 3 days/) && screen.getByText(/margin ৳149/));
  fireEvent.click(screen.getByText("Hide"));
  await screen.findByText("Show");
  assert.deepEqual(patches()[0].body, { isVisible: false });
  assert.ok(within(screen.getByText("Plain Tee").closest("li")!).getByText("Hidden"));
  fireEvent.click(screen.getByText("Feature"));
  await screen.findByText("Unfeature");
  assert.deepEqual(patches()[1].body, { isFeatured: true });
});

test("settings: save sends numbers (or null for never) and reports what the rule did; bad values show per field", async () => {
  on("GET", "/api/admin/settings", () => ok({ settings: { autoHideDays: 3, pendingHours: 12, confirmedHours: 24, supplierHours: 72, shippedHours: 168 } }));
  let reply: { status: number; body: unknown } = ok({ settings: {}, applied: { hidden: 2, shown: 0 } });
  on("PUT", "/api/admin/settings", () => reply);
  render(<AdminSettings />);
  await screen.findByText("Out-of-stock products");
  fireEvent.click(screen.getByText("Save settings"));
  await screen.findByText(/hid 2 and showed 0 products/);
  assert.deepEqual(calls.find((c) => c.method === "PUT")!.body, { autoHideDays: 3, pendingHours: 12, confirmedHours: 24, supplierHours: 72, shippedHours: 168 });

  fireEvent.click(screen.getByLabelText("Hide products that stay out of stock"));
  fireEvent.change(screen.getByLabelText(/Confirmed: not yet sent/), { target: { value: "" } });
  reply = { status: 422, body: { ok: false, error: { code: "invalid_settings", message: "Please correct the highlighted fields." }, fieldErrors: { confirmedHours: "Enter a whole number of hours from 1 to 720." } } };
  fireEvent.click(screen.getByText("Save settings"));
  await screen.findByText("Enter a whole number of hours from 1 to 720.");
  assert.equal(calls.filter((c) => c.method === "PUT").at(-1)!.body.autoHideDays, null);
});

test("dashboard: the money, the late orders and the sync status", async () => {
  const bucket = (o = {}) => ({ orders: 1, revenue: 2457, margin: 697, deliveryFees: 60, fulfillmentCost: 70, profit: 687, missingCostOrders: 0, ...o });
  on("GET", "/api/admin/dashboard", (_b, url) => ok({ data: {
    range: url.includes("range=today") ? "today" : "7d",
    stats: { placed: 4, byStatus: {}, realized: bucket(), expected: bucket({ orders: 2, profit: 100, missingCostOrders: 1 }), lost: bucket({ orders: 1, revenue: 500 }), openNow: { pending: 2, confirmed: 1, shipped: 1 } },
    delayed: [{ orderNo: "MSB-1003", status: "pending", customerName: "Salma", total: 549, hours: 13.4, limitHours: 12 }],
    unavailable: [{ orderNo: "MSB-1004", status: "confirmed", items: ["Sold Out Cap"] }],
    syncRuns: [{ kind: "quick", status: "failed", startedAt: "2026-11-08T10:00:00Z", finishedAt: null, productsSeen: 0, productsChanged: 0, error: "Supplier timed out" }],
    products: { outOfStock: 3, autoHidden: 1, hidden: 2 },
    content: { total: 20, done: 12, remaining: 8, stuck: 2 },
  } }));
  render(<AdminDashboard />);
  await screen.findByText("Delivered");
  assert.ok(screen.getByText("৳687 (28%)"), "profit with its share of sales");
  assert.ok(screen.getByText(/1 order has an item with no cost price/));
  assert.ok(screen.getByText(/Waiting too long/) && screen.getByText(/New for 13 h \(limit 12 h\)/));
  assert.ok(screen.getByText("Sold Out Cap", { exact: false }));
  assert.ok(screen.getByText(/Supplier sync failed/) && screen.getByText(/Supplier timed out/));
  assert.ok(screen.getByText("Product text (AI rewrite)") && screen.getByText("60%"), "rewrite progress");
  assert.ok(screen.getByText("12 of 20"));
  assert.equal(screen.getByText("Not rewritten yet").closest("a")?.getAttribute("href"), "/admin/products?filter=no_text");
  assert.ok(screen.getByText(/Stuck \(failed 3 times\)/));
  assert.equal(screen.getByText("To send to supplier".replace("To send to", "To send to")).closest("a")?.getAttribute("href"), "/admin/queue");
  fireEvent.click(screen.getByText("Today"));
  await waitFor(() => assert.ok(calls.some((c) => c.url.includes("range=today"))));
});

test("dashboard: a failed load can be retried", async () => {
  let fail = true;
  on("GET", "/api/admin/dashboard", () => (fail ? { status: 500, body: { ok: false, error: { code: "server_error", message: "Something went wrong. Please try again in a moment." } } } : ok({ data: { range: "7d", stats: { placed: 0, byStatus: {}, realized: {}, expected: {}, lost: {}, openNow: {} }, delayed: [], unavailable: [], syncRuns: [], products: { outOfStock: 0, autoHidden: 0, hidden: 0 }, content: null } })));
  render(<AdminDashboard />);
  await screen.findByText(/Something went wrong/);
  fail = false;
  fireEvent.click(screen.getByText("Try again"));
  await screen.findByText("No sync has run yet.");
});

const provider = (over: Record<string, unknown>) => ({ id: "gemini", type: "gemini", model: "gemini-flash-latest", status: "ready", missingEnv: [], pausedUntil: null, failures: 0, lastKind: null, lastError: null, calls: 0, ok: 0, failed: 0, avgMs: null, ...over });
const overview = (over: Record<string, unknown> = {}) => ({ providers: [provider({ calls: 12, ok: 10, failed: 2, avgMs: 1400 }), provider({ id: "groq", model: "openai/gpt-oss-120b", status: "paused", pausedUntil: "2099-01-01T10:30:00Z", failures: 2, lastKind: "rate_limit", lastError: "HTTP 429: quota" }), provider({ id: "cloudflare", status: "no_key", missingEnv: ["CLOUDFLARE_AI_TOKEN"] })], template: { used: 1, failed: 0 }, recent: [{ created_at: "2026-11-09T10:00:00Z", task: "caption", provider: "groq", model: "m", success: false, latency_ms: 800, error: "HTTP 429: quota", kind: "rate_limit" }], warnings: [], budgetMs: 25000, ...over });

test("ai: providers in order with their status, counts and problems; paused ones can be tried again", async () => {
  let current = overview();
  on("GET", "/api/admin/ai", () => ok({ data: current }));
  on("POST", "/api/admin/ai", (body) => { current = overview({ providers: [provider({ calls: 12 })] }); return ok({ data: current, got: body }); });
  render(<AdminAi />);
  await screen.findByText("Providers, in the order they are tried");
  assert.ok(screen.getByText("Ready") && screen.getByText("Paused") && screen.getByText("No key"));
  assert.ok(screen.getByText(/Last 24 h: 12 calls, 10 ok, 2 failed, average 1\.4 s/));
  assert.ok(screen.getByText(/Missing: CLOUDFLARE_AI_TOKEN/));
  assert.ok(screen.getByText(/after 2 failures: HTTP 429: quota/));
  assert.ok(screen.getByText(/Last 24 h: used 1 time\./));
  assert.ok(screen.getByText("rate_limit"));
  fireEvent.click(screen.getByText("Try paused providers again"));
  await screen.findByText(/will be tried again/);
  assert.deepEqual(calls.find((c) => c.method === "POST")?.body, { action: "resume" });
  await waitFor(() => assert.ok(!screen.queryByText("Try paused providers again")));
});

test("ai: config warnings are shown, a missing migration explains itself", async () => {
  on("GET", "/api/admin/ai", () => ok({ data: overview({ providers: [], warnings: ["groq: type must be one of gemini, openai, cloudflare, skipped"] }) }));
  render(<AdminAi />);
  await screen.findByText("Config problems");
  assert.ok(screen.getByText(/groq: type must be one of/) && screen.getByText(/Only the template is used/));
  cleanup();
  routes = [];
  on("GET", "/api/admin/ai", () => ({ status: 503, body: { ok: false, error: { code: "setup_needed", message: "The AI tables are not set up. Run supabase/migrations/0006_ai.sql in Supabase." } } }));
  render(<AdminAi />);
  await screen.findByText(/0006_ai\.sql/);
});

const platform = (over: Record<string, unknown>) => ({ platform: "telegram", label: "Telegram", on: true, ready: true, missing: [], size: "4:5", ...over });
const post = (over: Record<string, unknown>) => ({ id: 1, platform: "telegram", platformLabel: "Telegram", state: "posted", productName: "Polo Shirt", productCode: "P-1", captionPreview: "দারুণ পোলো শার্ট", imageUrl: "https://cdn.example/1.jpg", url: "https://t.me/mixshop/5", error: null, errorKind: null, attempts: 1, createdAt: "2026-11-09T05:00:00Z", postedAt: "2026-11-09T05:00:05Z", nextAttemptAt: null, canRetry: false, canSkip: false, ...over });
const social = (over: Record<string, unknown> = {}) => ({
  settings: { enabled: false, perDay: 3, cooldownDays: 14, platforms: { telegram: true, facebook: false, instagram: false } },
  platforms: [platform({}), platform({ platform: "facebook", label: "Facebook", on: false, ready: false, missing: ["META_PAGE_ID", "META_PAGE_ACCESS_TOKEN"] }), platform({ platform: "instagram", label: "Instagram", on: false, ready: false, missing: ["META_IG_USER_ID"] })],
  postedToday: 1, needsYou: 1, warnings: [],
  recent: [post({}), post({ id: 2, platform: "facebook", platformLabel: "Facebook", state: "needs_you", canRetry: true, canSkip: true, error: "Meta does not accept the access token", errorKind: "auth", attempts: 1, url: null, postedAt: null })],
  ...over,
});

test("social: status, platforms with missing secrets, recent posts and what needs the owner", async () => {
  on("GET", "/api/admin/social", () => ok({ data: social() }));
  render(<AdminSocial />);
  await screen.findByText("Recent posts");
  assert.ok(screen.getByText("Off") && screen.getByText(/Today: 1 of 3 posts/));
  assert.ok(screen.getByText(/1 post needs you/));
  assert.ok(screen.getByText(/Secrets missing, so it is skipped until you add: META_PAGE_ID, META_PAGE_ACCESS_TOKEN/));
  assert.ok(screen.getByText("Posted") && screen.getByText("Needs you"));
  assert.ok(screen.getByText(/auth: Meta does not accept the access token/));
  assert.equal(screen.getByText("Open the post").getAttribute("href"), "https://t.me/mixshop/5");
});

test("social: saving settings sends what was typed; a bad number is explained", async () => {
  on("GET", "/api/admin/social", () => ok({ data: social() }));
  let reject = true;
  on("POST", "/api/admin/social", () => (reject ? { status: 422, body: { ok: false, error: { code: "invalid_settings", message: "Please correct the highlighted fields." }, fieldErrors: { perDay: "Enter a whole number of posts from 1 to 10." } } } : ok({ data: social() })));
  render(<AdminSocial />);
  await screen.findByText("Automatic posting");
  fireEvent.click(screen.getByLabelText(/Post automatically/));
  fireEvent.change(screen.getByLabelText(/New products per day/), { target: { value: "0" } });
  fireEvent.click(screen.getByLabelText(/Facebook/));
  fireEvent.click(screen.getByText("Save settings"));
  await screen.findByText("Enter a whole number of posts from 1 to 10.");
  assert.deepEqual(calls.find((c) => c.method === "POST")?.body, { action: "save_settings", settings: { enabled: true, perDay: 0, cooldownDays: 14, platforms: { telegram: true, facebook: true, instagram: false } } });
  reject = false;
  fireEvent.change(screen.getByLabelText(/New products per day/), { target: { value: "2" } });
  fireEvent.click(screen.getByText("Save settings"));
  await screen.findByText(/Saved\. The next scheduled run/);
});

test("social: retry and skip a failed post", async () => {
  on("GET", "/api/admin/social", () => ok({ data: social() }));
  on("POST", "/api/admin/social", () => ok({ data: social() }));
  render(<AdminSocial />);
  await screen.findByText("Recent posts");
  fireEvent.click(screen.getByText("Retry"));
  await screen.findByText(/will try this post again/);
  assert.deepEqual(calls.filter((c) => c.method === "POST").at(-1)?.body, { action: "retry", id: 2 });
  fireEvent.click(screen.getByText("Skip"));
  await waitFor(() => assert.deepEqual(calls.filter((c) => c.method === "POST").at(-1)?.body, { action: "skip", id: 2 }));
});

test("social: a missing migration explains itself", async () => {
  on("GET", "/api/admin/social", () => ({ status: 503, body: { ok: false, error: { code: "setup_needed", message: "The social tables are not set up. Run supabase/migrations/0007_social.sql in Supabase." } } }));
  render(<AdminSocial />);
  await screen.findByText(/0007_social\.sql/);
});
