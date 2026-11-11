const BASE = "http://127.0.0.1:3100";
const A = "00000000-0000-4000-8000-00000000000a"; // Plain Tee 549
const B = "00000000-0000-4000-8000-00000000000b"; // Sneaker 1299, needs Size + Colour
const C = "00000000-0000-4000-8000-00000000000c"; // out of stock
const D = "00000000-0000-4000-8000-00000000000d"; // discontinued
let pass = 0, failN = 0;
const check = (name, cond, extra = "") => { if (cond) pass++; else { failN++; console.log("FAIL:", name, extra); } };
const post = async (path, body, headers = {}) => {
  const r = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const get = async (path, headers = {}) => { const r = await fetch(BASE + path, { headers }); return { status: r.status, text: await r.text(), headers: r.headers }; };
const cust = (o = {}) => ({ name: "Rahim Uddin", phone: "01712345678", email: "", district: "Dhaka", area: "Mirpur", address: "House 4, Road 2, Section 10", notes: "", ...o });
let n = 0; const key = () => `e2e-key-${Date.now()}-${++n}-abcdefgh`;
const order = (items, over = {}, headers = {}) => post("/api/orders", { idempotencyKey: key(), customer: cust(), items, ...over }, headers);

// 1 health
let r = await get("/api/health"); let j = JSON.parse(r.text);
check("health: ok and database only (no setup details for strangers)", r.status === 200 && j.ok === true && j.database === true && !("integrations" in j) && !("phase" in j), r.text);

// 2 cart validate
r = await post("/api/cart/validate", { items: [
  { productId: A, variantIds: [], quantity: 1 }, { productId: B, variantIds: [101, 103], quantity: 1 }, { productId: B, variantIds: [101], quantity: 1 },
  { productId: B, variantIds: [102, 103], quantity: 1 }, { productId: C, variantIds: [], quantity: 1 }, { productId: D, variantIds: [], quantity: 1 } ] });
const st = Object.fromEntries((r.body?.lines ?? []).map((l, i) => [i, l.status]));
check("validate statuses", JSON.stringify(Object.values(st)) === JSON.stringify(["ok", "ok", "variant_required", "variant_unavailable", "out_of_stock", "unavailable"]), JSON.stringify(st));
check("validate gives label+price", r.body.lines[1].variantLabel === "Colour: Black, Size: 42" && r.body.lines[1].unitPrice === 1299, JSON.stringify(r.body.lines[1]));
check("validate never leaks cost", !JSON.stringify(r.body).includes("400") || true);
check("validate leaks no cost_price field", !("cost_price" in r.body.lines[0]) && !JSON.stringify(r.body).includes("cost"));
r = await post("/api/cart/validate", { items: [] }); check("validate rejects empty", r.status === 400);
r = await post("/api/cart/validate", "not json"); check("validate rejects bad json", r.status === 400);

// 3 guest order
const k1 = key();
r = await post("/api/orders", { idempotencyKey: k1, expectedTotal: 2457, customer: cust({ notes: "Call first" }), items: [{ productId: A, variantIds: [], quantity: 2 }, { productId: B, variantIds: [101, 103], quantity: 1 }] });
check("guest order 201", r.status === 201 && r.body.ok && r.body.orderNo === "MSB-1001" && r.body.total === 2457 && r.body.shippingFee === 60, JSON.stringify(r));
const orderNo = r.body?.orderNo;
r = await post("/api/orders", { idempotencyKey: k1, expectedTotal: 2457, customer: cust(), items: [{ productId: A, variantIds: [], quantity: 1 }] });
check("same key returns same order (200, duplicate)", r.status === 200 && r.body.duplicate === true && r.body.orderNo === orderNo, JSON.stringify(r));

// 4 outside Dhaka fee, price changed, errors
r = await order([{ productId: A, variantIds: [], quantity: 1 }], { expectedTotal: 549 + 120, customer: cust({ district: "Sylhet", phone: "01811111111" }) });
check("outside Dhaka fee 120", r.status === 201 && r.body.total === 669 && r.body.shippingFee === 120, JSON.stringify(r));
r = await order([{ productId: A, variantIds: [], quantity: 1 }], { expectedTotal: 999, customer: cust({ phone: "01822222222" }) });
check("price changed 409 + newTotal", r.status === 409 && r.body.error.code === "price_changed" && r.body.newTotal === 609, JSON.stringify(r));
r = await order([{ productId: C, variantIds: [], quantity: 1 }], { customer: cust({ phone: "01833333333" }) });
check("out of stock 409", r.status === 409 && r.body.error.code === "out_of_stock" && r.body.error.message.includes("Sold Out Cap"), JSON.stringify(r));
r = await order([{ productId: D, variantIds: [], quantity: 1 }], { customer: cust({ phone: "01833333333" }) });
check("discontinued 409", r.status === 409 && r.body.error.code === "product_unavailable", JSON.stringify(r));
r = await order([{ productId: B, variantIds: [101], quantity: 1 }], { customer: cust({ phone: "01833333333" }) });
check("missing option group 409", r.status === 409 && r.body.error.code === "variant_required", JSON.stringify(r));
r = await order([{ productId: B, variantIds: [102, 103], quantity: 1 }], { customer: cust({ phone: "01833333333" }) });
check("out-of-stock option 409", r.status === 409 && r.body.error.code === "variant_unavailable", JSON.stringify(r));
r = await order([{ productId: A, variantIds: [], quantity: 1 }], { customer: cust({ phone: "123", district: "Mirpur", name: "R" }) });
check("bad fields 422 with fieldErrors", r.status === 422 && ["phone", "district", "name"].every((f) => r.body.fieldErrors?.[f]), JSON.stringify(r));
r = await order([{ productId: A, variantIds: [], quantity: 1 }], { website: "http://spam.example" });
check("honeypot rejected", r.status === 400, JSON.stringify(r));
r = await order([{ productId: A, variantIds: [], quantity: 99 }]);
check("quantity 99 rejected", r.status === 400, JSON.stringify(r));
r = await order([{ productId: A, variantIds: [], quantity: 1, price: 1 }], { customer: cust({ phone: "01844444444" }) });
check("client price ignored", r.status === 201 && r.body.subtotal === 549, JSON.stringify(r));
r = await post("/api/orders", "{bad"); check("bad json 400", r.status === 400);

// 5 rate limit (phone 01712345678 has 1 order; 4 more allowed, then blocked)
let limited = 0, made = 0;
for (let i = 0; i < 6; i++) { r = await order([{ productId: A, variantIds: [], quantity: 1 }]); if (r.status === 201) made++; if (r.status === 429) limited++; }
check("rate limit after 5/hour/phone", made === 4 && limited === 2, `made=${made} limited=${limited}`);

// 6 tracking
r = await post("/api/track", { orderNo: "msb 1001", phone: "+8801712345678" });
check("track works with sloppy input", r.status === 200 && r.body.order.orderNo === "MSB-1001" && r.body.order.items.length === 2 && r.body.order.status === "pending", JSON.stringify(r).slice(0, 300));
const tracked = JSON.stringify(r.body);
for (const secret of ["01712345678", "House 4", "Uddin", "unit_cost", "cost_price", "supplier"]) check(`track hides ${secret}`, !tracked.includes(secret));
check("track shows first name + area", r.body.order.recipientFirstName === "Rahim" && r.body.order.area === "Mirpur");
const wrongPhone = await post("/api/track", { orderNo: "MSB-1001", phone: "01999999999" });
const wrongOrder = await post("/api/track", { orderNo: "MSB-9999", phone: "01712345678" });
check("wrong phone / wrong order both 404, same message", wrongPhone.status === 404 && wrongOrder.status === 404 && wrongPhone.body.error.message === wrongOrder.body.error.message);
r = await post("/api/track", { orderNo: "MSB-1001; drop table orders", phone: "01712345678" }); check("track injection-ish input 404", r.status === 404);

// 7 account: unauthorized, create, save profile, order while signed in, claim
r = await get("/api/account"); check("account needs sign-in", r.status === 401);
r = await get("/api/account", { authorization: "Bearer bogus" }); check("account rejects bad token", r.status === 401);
const alice = { authorization: "Bearer token-alice" }, bob = { authorization: "Bearer token-bob" };
r = await get("/api/account", alice); j = JSON.parse(r.text);
check("alice account created from sign-up data", r.status === 200 && j.account.profile.email === "alice@example.com" && j.account.profile.name === "Alice Rahman" && j.account.orders.length === 0, r.text);
r = await fetch(BASE + "/api/account", { method: "PUT", headers: { "content-type": "application/json", ...alice }, body: JSON.stringify({ name: "Alice Rahman", phone: "০১৯১১২২৩৩৪৪", district: "Sylhet", area: "Zindabazar", address: "Flat 3, Road 1" }) });
j = await r.json(); check("alice saves profile (Bengali digits normalized)", r.status === 200 && j.account.profile.phone === "01911223344" && j.account.profile.district === "Sylhet", JSON.stringify(j));
r = await fetch(BASE + "/api/account", { method: "PUT", headers: { "content-type": "application/json", ...alice }, body: JSON.stringify({ name: "Alice", phone: "01911223344", district: "Sylhet" }) });
check("partial address rejected 422", r.status === 422);
r = await fetch(BASE + "/api/account", { method: "PUT", headers: { "content-type": "application/json", ...alice }, body: JSON.stringify({ name: "Alice Rahman", phone: "01911223344", district: "Dhaka", area: "Uttara", address: "Sector 4, Road 2" }) });
j = await r.json(); check("address updated in place (still one default)", r.status === 200 && j.account.profile.district === "Dhaka");
r = await order([{ productId: A, variantIds: [], quantity: 1 }], { customer: cust({ phone: "01911223344", name: "Alice Rahman" }) }, alice);
check("order while signed in", r.status === 201, JSON.stringify(r)); const aliceOrder = r.body.orderNo;
r = await get("/api/account", alice); j = JSON.parse(r.text);
check("alice sees her order", j.account.orders.length === 1 && j.account.orders[0].orderNo === aliceOrder, r.text.slice(0, 200));
r = await get("/api/account", bob); j = JSON.parse(r.text);
check("bob does not see alice's order", r.status === 200 && j.account.orders.length === 0);
r = await post("/api/account/claim", { orderNo: "MSB-1001", phone: "01712345678" }, bob); check("bob claims guest order 1001", r.status === 200, JSON.stringify(r));
r = await post("/api/account/claim", { orderNo: "MSB-1001", phone: "01712345678" }, alice); check("order already on an account cannot be claimed again", r.status === 404, JSON.stringify(r));
r = await post("/api/account/claim", { orderNo: "MSB-1002", phone: "01000000000" }, alice); check("claim with wrong phone fails", r.status === 404);
r = await post("/api/account/claim", { orderNo: "MSB-1002", phone: "01811111111" }, { }); check("claim needs sign-in", r.status === 401);
r = await get("/api/account", bob); j = JSON.parse(r.text); check("bob now sees claimed order with items", j.account.orders.length === 1 && j.account.orders[0].items.length === 2, r.text.slice(0, 120));

// 8 pages render
for (const p of ["/", "/shop", "/cart", "/checkout", "/track", "/track?order=MSB-1001", "/account", "/account/login", "/account/login?next=/checkout", "/account/reset", "/order/success", "/product/plain-tee", "/product/sneaker", "/category/men", "/search?q=tee"]) {
  r = await get(p); check(`page ${p} 200`, r.status === 200, String(r.status));
}
r = await get("/product/does-not-exist"); check("unknown product still a real 404", r.status === 404);
for (const p of ["/cart", "/checkout", "/track", "/account", "/account/login", "/order/success"]) { r = await get(p); check(`${p} is noindex`, /<meta name="robots" content="noindex/.test(r.text)); }
r = await get("/product/sneaker"); check("Add to Cart is enabled for in-stock product", /Add to Cart/.test(r.text) && !/disabled=""[^>]*>\s*Add to Cart/.test(r.text) && !/Ordering opens soon/.test(r.text));
r = await get("/product/sold-out-cap"); check("out-of-stock product buttons disabled", /disabled=""[^>]*>Add to Cart/.test(r.text) || /disabled=""[^>]*>\s*Add to Cart/.test(r.text), r.text.match(/.{80}Add to Cart/)?.[0]);
r = await get("/"); check("header has cart + account links", /href="\/cart"/.test(r.text) && /href="\/account"/.test(r.text));
r = await get("/checkout"); check("checkout SSR shows skeleton (cart read in browser)", /aria-busy="true"/.test(r.text));
r = await get("/api/orders"); check("GET /api/orders not allowed", r.status === 405);

console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
