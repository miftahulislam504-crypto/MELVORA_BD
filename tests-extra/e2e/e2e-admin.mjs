import { execSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const BASE = "http://127.0.0.1:3100";
const TG = "http://127.0.0.1:3999";
const keys = JSON.parse(readFileSync("/tmp/e2e/keys.json", "utf8"));
const A = "00000000-0000-4000-8000-00000000000a"; // Plain Tee 549 / cost 400
const B = "00000000-0000-4000-8000-00000000000b"; // Sneaker 1299 / cost 900, Size + Colour
const C = "00000000-0000-4000-8000-00000000000c"; // Sold Out Cap: out of stock for 4 days
let pass = 0, failN = 0;
const check = (name, cond, extra = "") => { if (cond) pass++; else { failN++; console.log("FAIL:", name, extra); } };
const sql = (q) => execSync(`psql -h /tmp -p 5433 -U postgres -d shop -Atq -v ON_ERROR_STOP=1 -c "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim();

const alice = { authorization: "Bearer token-alice" }; // admin
const bob = { authorization: "Bearer token-bob" };     // signed in, not an admin
const call = async (method, path, body, headers = {}) => {
  const r = await fetch(BASE + path, { method, headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, headers: r.headers };
};
const admin = (m, p, b) => call(m, p, b, alice);
const tg = async () => (await (await fetch(TG + "/messages")).json());
let n = 0; const key = () => `adm-key-${Date.now()}-${++n}-abcdefgh`;
const cust = (o = {}) => ({ name: "Rahim Uddin", phone: "01712345678", email: "", district: "Dhaka", area: "Mirpur", address: "House 4, Road 2", notes: "Call first", ...o });
const order = (items, c = {}) => call("POST", "/api/orders", { idempotencyKey: key(), customer: cust(c), items });

// ------------------------------------------------------------------ seed
sql(`truncate orders, order_items, order_events, order_alerts, customers, addresses, admin_users, product_variants, product_images, products, categories restart identity cascade`);
sql(`alter sequence order_no_seq restart with 1001`);
sql(`insert into auth.users (id, email) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','alice@example.com'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','bob@example.com') on conflict do nothing`);
sql(`insert into admin_users (user_id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')`);
sql(`insert into categories (supplier_category_id, name, slug) values (1,'Men','men')`);
sql(`insert into products (id, supplier_product_id, product_code, category_id, name, slug, selling_price, cost_price, in_stock, thumbnail_url) values
 ('${A}', 11, 'TEE-1', 1, 'Plain Tee', 'plain-tee', 549, 400, true, 'https://img.test/a.webp'),
 ('${B}', 22, 'SNK-1', 1, 'Sneaker', 'sneaker', 1299, 900, true, 'https://img.test/b.webp'),
 ('${C}', 33, 'CAP-1', 1, 'Sold Out Cap', 'sold-out-cap', 299, 200, false, null)`);
sql(`update products set out_of_stock_since = now() - interval '4 days' where slug = 'sold-out-cap'`);
sql(`insert into product_variants (id, product_id, option_name, option_value, in_stock, supplier_variant_id, supplier_attribute_id) overriding system value values
 (101,'${B}','Size','42',true,7,2),(102,'${B}','Size','43',false,8,2),(103,'${B}','Colour','Black',true,9,3)`);
sql(`update app_settings set value = '{"auto_hide_days": 3, "pending_hours": 12, "confirmed_hours": 24, "supplier_hours": 72, "shipped_hours": 168}' where key = 'ops'`);
await fetch(TG + "/reset");

// ------------------------------------------------------------------ 1 who may enter
let r = await call("GET", "/api/admin/me"); check("anonymous: 401", r.status === 401);
r = await call("GET", "/api/admin/me", undefined, bob); check("signed in but not admin: 403", r.status === 403, r.text);
r = await call("GET", "/api/admin/me", undefined, { authorization: "Bearer bogus" }); check("bad token: 401", r.status === 401);
r = await admin("GET", "/api/admin/me"); check("admin: 200 with email", r.status === 200 && r.json.email === "alice@example.com", r.text);
const endpoints = [["GET", "/api/admin/dashboard"], ["GET", "/api/admin/orders"], ["GET", "/api/admin/orders/MSB-1001"], ["PATCH", "/api/admin/orders/MSB-1001", { adminNote: "x" }], ["GET", "/api/admin/queue"], ["GET", "/api/admin/products"],
  ["PATCH", `/api/admin/products/${A}`, { isFeatured: true }], ["GET", "/api/admin/settings"], ["PUT", "/api/admin/settings", {}], ["POST", "/api/admin/stock"]];
for (const [m, p, b] of endpoints) {
  const anon = await call(m, p, b), notAdmin = await call(m, p, b, bob);
  check(`${m} ${p}: anonymous 401, non-admin 403`, anon.status === 401 && notAdmin.status === 403, `${anon.status}/${notAdmin.status}`);
}

// ------------------------------------------------------------------ 2 orders come in (new-order alert links to admin)
r = await order([{ productId: A, variantIds: [], quantity: 2 }, { productId: B, variantIds: [101, 103], quantity: 1 }]); check("order 1001 placed", r.status === 201 && r.json.orderNo === "MSB-1001", r.text);
r = await order([{ productId: A, variantIds: [], quantity: 1 }], { name: "Karim Hossain", phone: "01722222222", district: "Sylhet", area: "Zindabazar", address: "Flat 2" }); check("order 1002 placed", r.json?.orderNo === "MSB-1002");
r = await order([{ productId: A, variantIds: [], quantity: 1 }], { name: "Salma Begum", phone: "01733333333" }); check("order 1003 placed", r.json?.orderNo === "MSB-1003");
let msgs = await tg();
check("new-order alert reached Telegram with an admin link", msgs.length === 3 && msgs[0].text.includes("Open in admin: http://localhost:3100/admin/orders/MSB-1001"), JSON.stringify(msgs[0]));

// ------------------------------------------------------------------ 3 inbox
r = await admin("GET", "/api/admin/orders?filter=new"); check("inbox: 3 new orders, newest first", r.json.total === 3 && r.json.items[0].orderNo === "MSB-1003", r.text.slice(0, 200));
check("inbox row has what the owner needs", r.json.items[2].phone === "01712345678" && r.json.items[2].itemCount === 3 && r.json.items[2].district === "Dhaka" && r.json.items[2].total === 2457);
r = await admin("GET", "/api/admin/orders?filter=new&q=Karim"); check("search by name", r.json.total === 1 && r.json.items[0].orderNo === "MSB-1002");
r = await admin("GET", "/api/admin/orders?filter=new&q=" + encodeURIComponent("+8801733333333")); check("search by phone in any format", r.json.total === 1 && r.json.items[0].orderNo === "MSB-1003", r.text.slice(0, 200));
r = await admin("GET", "/api/admin/orders?filter=new&q=msb 1001"); check("search by order number", r.json.total === 1 && r.json.items[0].orderNo === "MSB-1001", r.text.slice(0, 200));
r = await admin("GET", "/api/admin/orders?filter=new&q=" + encodeURIComponent("a,b);drop table orders;--")); check("odd search text is harmless", r.status === 200 && r.json.total === 0, r.text.slice(0, 200));
r = await admin("GET", "/api/admin/orders?filter=confirmed"); check("nothing confirmed yet", r.json.total === 0);
r = await admin("GET", "/api/admin/orders?filter=bogus&page=-4"); check("bad filter and page fall back", r.status === 200 && r.json.page === 1 && r.json.total === 3);

// ------------------------------------------------------------------ 4 order detail
r = await admin("GET", "/api/admin/orders/MSB-1001"); const o = r.json?.order;
check("detail: full customer + address", o?.customer.phone === "01712345678" && o.address.addressLine === "House 4, Road 2" && o.customerNote === "Call first", r.text.slice(0, 300));
check("detail: supplier ids joined in", o?.items[1].product.supplierProductId === 22 && o.items[1].product.productCode === "SNK-1" && JSON.stringify(o.items[1].variants.map((v) => v.supplierVariantId).sort()) === "[7,9]", JSON.stringify(o?.items[1]));
check("detail: margin (549-400)*2 + (1299-900) = 697", o?.margin === 697 && o.marginIncomplete === false, String(o?.margin));
r = await admin("GET", "/api/admin/orders/not-an-order"); check("detail: bad order number 404", r.status === 404);
r = await admin("GET", "/api/admin/orders/MSB-9999"); check("detail: unknown order 404", r.status === 404);

// ------------------------------------------------------------------ 5 the pipeline
r = await admin("PATCH", "/api/admin/orders/MSB-1001", { status: "shipped" }); check("pending cannot jump to shipped (409)", r.status === 409 && /New.*Shipped/.test(r.json.error.message), r.text);
r = await admin("PATCH", "/api/admin/orders/MSB-1001", { status: "flying" }); check("unknown status 400", r.status === 400);
r = await admin("PATCH", "/api/admin/orders/MSB-1001", {}); check("empty change 400", r.status === 400);
r = await admin("PATCH", "/api/admin/orders/MSB-1001", { status: "confirmed", eventNote: "We called you" }); check("confirm with a note", r.status === 200 && r.json.order.status === "confirmed" && r.json.order.events.at(-1).note === "We called you", r.text.slice(0, 200));
r = await call("POST", "/api/track", { orderNo: "MSB-1001", phone: "01712345678" });
check("customer sees the note and 'confirmed' on /track", r.json.order.status === "confirmed" && r.json.order.events.some((e) => e.note === "We called you"));
r = await admin("PATCH", "/api/admin/orders/MSB-1001", { adminNote: "VIP customer, call before sending" }); check("internal note saved without a status change", r.status === 200 && r.json.order.adminNote === "VIP customer, call before sending" && r.json.order.status === "confirmed");
r = await call("POST", "/api/track", { orderNo: "MSB-1001", phone: "01712345678" }); check("internal note never reaches the customer", !r.text.includes("VIP customer"));
r = await admin("GET", "/api/admin/queue"); check("queue has the confirmed order, with a copyable sheet's data", r.json.orders.length === 1 && r.json.orders[0].orderNo === "MSB-1001" && r.json.orders[0].items[1].variants.length === 2, r.text.slice(0, 200));
r = await admin("PATCH", "/api/admin/orders/MSB-1001", { status: "sent_to_supplier", supplierOrderRef: "SUP-77", fulfillmentCost: 70 }); check("mark sent to supplier", r.status === 200 && r.json.order.status === "sent_to_supplier" && r.json.order.supplierOrderRef === "SUP-77" && r.json.order.fulfillmentCost === 70, r.text.slice(0, 300));
r = await admin("GET", "/api/admin/queue"); check("queue is empty after sending", r.json.orders.length === 0);
r = await admin("PATCH", "/api/admin/orders/MSB-1001", { status: "shipped", trackingCode: "PTH123" }); check("shipped with tracking", r.status === 200 && r.json.order.trackingCode === "PTH123");
r = await call("POST", "/api/track", { orderNo: "MSB-1001", phone: "01712345678" }); check("customer sees the tracking code", r.json.order.trackingCode === "PTH123" && r.json.order.status === "shipped");
r = await admin("PATCH", "/api/admin/orders/MSB-1001", { status: "delivered" }); check("delivered", r.status === 200 && r.json.order.status === "delivered" && r.json.order.paymentStatus === "paid", r.text.slice(0, 200));
r = await admin("PATCH", "/api/admin/orders/MSB-1001", { status: "cancelled" }); check("delivered cannot be cancelled", r.status === 409);
r = await admin("PATCH", "/api/admin/orders/MSB-1002", { status: "cancelled", eventNote: "Customer asked to cancel" }); check("cancel a new order", r.status === 200 && r.json.order.status === "cancelled");
r = await admin("PATCH", "/api/admin/orders/MSB-1002", { status: "confirmed" }); check("cancelled is final", r.status === 409);
r = await admin("PATCH", "/api/admin/orders/MSB-1003", { fulfillmentCost: -5 }); check("negative cost rejected", r.status === 400);
r = await admin("PATCH", "/api/admin/orders/MSB-1003", { trackingCode: "x".repeat(81) }); check("too-long text rejected", r.status === 400);
r = await admin("PATCH", "/api/admin/orders/MSB-9999", { adminNote: "x" }); check("changing an unknown order 404", r.status === 404);

// ------------------------------------------------------------------ 6 profit dashboard
r = await admin("GET", "/api/admin/dashboard?range=all"); let d = r.json.data;
check("dashboard: realized = the delivered order", d.stats.realized.orders === 1 && d.stats.realized.revenue === 2457 && d.stats.realized.margin === 697, JSON.stringify(d.stats.realized));
check("dashboard: profit 697 + 60 delivery fee - 70 cost = 687", d.stats.realized.profit === 687, String(d.stats.realized.profit));
check("dashboard: one open order, one lost", d.stats.expected.orders === 1 && d.stats.lost.orders === 1 && d.stats.openNow.pending === 1, JSON.stringify(d.stats));
r = await admin("GET", "/api/admin/dashboard?range=today"); check("dashboard: 'today' sees today's orders", r.json.data.stats.placed === 3);
r = await admin("GET", "/api/admin/dashboard?range=bogus"); check("dashboard: bad range falls back", r.status === 200 && r.json.data.range === "7d");

// ------------------------------------------------------------------ 7 products + the out-of-stock rule
r = await admin("GET", "/api/admin/products?filter=out_of_stock"); check("products: filter out of stock", r.json.total === 1 && r.json.items[0].slug === "sold-out-cap" && r.json.items[0].costPrice === 200);
r = await admin("GET", "/api/admin/products?q=sneak"); check("products: search", r.json.total === 1 && r.json.items[0].slug === "sneaker");
let pub = await call("GET", "/product/plain-tee"); check("tee is on sale", pub.status === 200);
pub = await call("GET", "/product/sold-out-cap"); check("cap (out of stock 4 days) is still listed before the rule runs", pub.status === 200);
r = await admin("PATCH", `/api/admin/products/${A}`, { isVisible: false }); check("hide a product by hand", r.status === 200 && r.json.product.isVisible === false && r.json.product.hiddenReason === "manual", r.text);
pub = await call("GET", "/product/plain-tee"); check("a hidden product is gone from the shop", pub.status === 404);
r = await admin("POST", "/api/admin/stock"); check("the rule hides the cap but never shows the tee hidden by hand", r.status === 200 && r.json.applied.hidden === 1 && r.json.applied.shown === 0, r.text);
pub = await call("GET", "/product/plain-tee"); check("the tee hidden by hand stays hidden", pub.status === 404);
r = await admin("PATCH", `/api/admin/products/${A}`, { isVisible: true, isFeatured: true }); check("show + feature", r.status === 200 && r.json.product.isVisible && r.json.product.isFeatured && r.json.product.hiddenReason === null);
pub = await call("GET", "/product/plain-tee"); check("back on sale", pub.status === 200);
r = await admin("PATCH", `/api/admin/products/${A}`, { isVisible: "yes" }); check("bad product change 400", r.status === 400);
r = await admin("PATCH", "/api/admin/products/not-a-uuid", { isFeatured: true }); check("bad product id 404", r.status === 404);
pub = await call("GET", "/product/sold-out-cap"); check("hidden cap is gone from the shop", pub.status === 404);
r = await admin("GET", "/api/admin/products?filter=auto_hidden"); check("shows as hidden automatically", r.json.total === 1 && r.json.items[0].hiddenReason === "auto_out_of_stock");
sql(`update products set in_stock = true where slug = 'sold-out-cap'`);
r = await admin("POST", "/api/admin/stock"); check("back in stock: shown again by the rule", r.json.applied.shown === 1);
pub = await call("GET", "/product/sold-out-cap"); check("cap is back on sale", pub.status === 200);
sql(`update products set in_stock = false where slug = 'sold-out-cap'`);   // out of stock again, clock restarts

// ------------------------------------------------------------------ 8 settings
r = await admin("GET", "/api/admin/settings"); check("settings: defaults", r.json.settings.autoHideDays === 3 && r.json.settings.pendingHours === 12, r.text);
r = await admin("PUT", "/api/admin/settings", { autoHideDays: 1.5, pendingHours: 0, confirmedHours: 24, supplierHours: 72, shippedHours: 168 }); check("settings: bad values 422 with field errors", r.status === 422 && r.json.fieldErrors.autoHideDays && r.json.fieldErrors.pendingHours && !r.json.fieldErrors.confirmedHours, r.text);
r = await admin("PUT", "/api/admin/settings", { autoHideDays: 0, pendingHours: 12, confirmedHours: 24, supplierHours: 72, shippedHours: 168 }); check("settings: 0 days hides at once and reports it", r.status === 200 && r.json.applied.hidden === 1, r.text);
r = await admin("PUT", "/api/admin/settings", { autoHideDays: null, pendingHours: 12, confirmedHours: 24, supplierHours: 72, shippedHours: 168 });
sql(`update products set is_visible = true, hidden_reason = null where slug = 'sold-out-cap'`);
r = await admin("POST", "/api/admin/stock"); check("settings: null switches the rule off", r.json.applied.hidden === 0);
r = await admin("PUT", "/api/admin/settings", { autoHideDays: 3, pendingHours: 12, confirmedHours: 24, supplierHours: 72, shippedHours: 168 }); check("settings: back to 3 days", r.status === 200);

// ------------------------------------------------------------------ 9 late orders, flags and the alert job
sql(`update orders set created_at = now() - interval '13 hours' where order_no = 'MSB-1003'`);
sql(`update order_events set created_at = now() - interval '13 hours' where order_id = (select id from orders where order_no = 'MSB-1003')`);
r = await admin("GET", "/api/admin/dashboard?range=all"); d = r.json.data;
check("dashboard lists the late order", d.delayed.length === 1 && d.delayed[0].orderNo === "MSB-1003" && d.delayed[0].limitHours === 12 && d.delayed[0].hours >= 13, JSON.stringify(d.delayed));
r = await admin("GET", "/api/admin/orders?filter=new"); check("inbox flags the late order", r.json.items.find((i) => i.orderNo === "MSB-1003").delayedHours >= 13);
sql(`insert into order_items (order_id, product_id, name_snapshot, quantity, unit_price, unit_cost) select id, '${C}', 'Sold Out Cap', 1, 299, 200 from orders where order_no = 'MSB-1003'`);
r = await admin("GET", "/api/admin/dashboard?range=all"); check("dashboard flags an open order that has an out-of-stock item", r.json.data.unavailable.length === 1 && r.json.data.unavailable[0].items.includes("Sold Out Cap"), JSON.stringify(r.json.data.unavailable));

const jobEnv = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_SERVICE_ROLE_KEY: keys.service, NEXT_PUBLIC_SITE_URL: "http://localhost:3100", TELEGRAM_BOT_TOKEN: "123:fake", TELEGRAM_ADMIN_CHAT_ID: "999", TELEGRAM_API_BASE: TG };
const runJob = (env = jobEnv) => spawnSync("npx", ["tsx", "automation/alerts/run.ts"], { cwd: "/home/claude/mix-shop-bd", env, encoding: "utf8", timeout: 60000 });
await fetch(TG + "/reset");
let job = runJob(); msgs = await tg();
check("alert job: exits cleanly and sends one digest", job.status === 0 && msgs.length === 1, job.stdout + job.stderr);
check("digest names the late order, the stock problem and links to admin", /MSB-1003 · Salma Begum · ৳1,?\d* ?·? ?New for 13 h/.test(msgs[0]?.text ?? "") || (msgs[0]?.text ?? "").includes("MSB-1003") && msgs[0].text.includes("Waiting too long") && msgs[0].text.includes("Items out of stock in open orders") && msgs[0].text.includes("http://localhost:3100/admin"), msgs[0]?.text);
check("alerts are remembered", sql(`select count(*) from order_alerts`) === "2", sql(`select kind, status from order_alerts`));
job = runJob(); msgs = await tg();
check("running again sends nothing new (each problem is reported once)", job.status === 0 && msgs.length === 1, job.stdout);
r = await admin("GET", "/api/admin/dashboard?range=all"); check("the dashboard still shows the late order after it was alerted", r.json.data.delayed.length === 1);

// a failing Telegram must not lose alerts
sql(`insert into orders (customer_name, customer_phone, shipping_address, subtotal, total, status, created_at) values ('Late Two', '01744444444', '{}', 100, 100, 'pending', now() - interval '20 hours')`);
await fetch(TG + "/fail?n=1");
job = runJob(); msgs = await tg();
check("Telegram failing: the job still exits cleanly and keeps the alert pending", job.status === 0 && msgs.length === 1 && sql(`select count(*) from order_alerts`) === "2", job.stdout);
job = runJob(); msgs = await tg();
check("next run delivers it", job.status === 0 && msgs.length === 2 && msgs[1].text.includes("Late Two") && sql(`select count(*) from order_alerts`) === "3", msgs[1]?.text);
const noTelegram = { ...jobEnv }; delete noTelegram.TELEGRAM_BOT_TOKEN;
sql(`insert into orders (customer_name, customer_phone, shipping_address, subtotal, total, status, created_at) values ('Late Three', '01755555555', '{}', 100, 100, 'pending', now() - interval '30 hours')`);
job = runJob(noTelegram);
check("Telegram not configured: nothing is marked as sent", job.status === 0 && sql(`select count(*) from order_alerts`) === "3", job.stdout);

// ------------------------------------------------------------------ 10 screens
for (const p of ["/admin", "/admin/orders", "/admin/orders?filter=shipped", "/admin/orders/MSB-1001", "/admin/queue", "/admin/products", "/admin/products?filter=hidden", "/admin/settings"]) {
  r = await call("GET", p); check(`page ${p} renders`, r.status === 200, String(r.status));
  check(`page ${p} is noindex and has no shop header`, /<meta name="robots" content="noindex/.test(r.text) && !/href="\/cart"/.test(r.text), "");
}
r = await call("GET", "/admin/orders/garbage"); check("page: a mistyped order number still opens (the screen says 'not found')", r.status === 200 && /<meta name="robots" content="noindex/.test(r.text) && !/MSB-100\d/.test(r.text));
r = await admin("GET", "/api/admin/orders/garbage%3Cscript%3E"); check("api: a weird order number is a plain 404", r.status === 404);
r = await call("GET", "/admin"); check("the admin page ships no data (everything is fetched after sign-in)", !/MSB-100\d/.test(r.text) && !/01712345678/.test(r.text));
r = await call("GET", "/"); check("the shop keeps its header", /href="\/cart"/.test(r.text));
r = await call("GET", "/robots.txt"); check("robots.txt: the whole site is closed to crawlers until indexing is switched on", /Disallow: \/\s/.test(r.text), r.text);
check("robots source also lists /admin for when indexing is on", readFileSync("/home/claude/mix-shop-bd/src/app/robots.ts", "utf8").includes('"/admin"'));
r = await call("GET", "/account/login?next=/admin/orders/MSB-1001"); check("sign-in page accepts a return path into admin", r.status === 200);
r = await call("GET", "/api/health"); check("health is public but minimal", r.json.ok === true && r.json.database === true && !("integrations" in r.json), r.text.slice(0, 80));

console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
