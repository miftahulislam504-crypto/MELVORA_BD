import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseDropbazarCategory, describeShape, extractDropbazarItems, extractDropbazarPaging, feedCategoryNames, fetchAllDropbazarProducts, normalizeDropbazarProduct, probeDropbazar, toStockFlag, type DropbazarConfig } from "./dropbazar";
import { prepareProduct, type PrepareContext } from "./prepare";
import { DEFAULT_POLICY } from "./pricing";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function cfg(handler: (url: string, headers: Record<string, string>) => Response, extra: Partial<DropbazarConfig> = {}): DropbazarConfig {
  return {
    baseUrl: "https://shop.test/api/v1",
    apiKey: "tok",
    retryBaseMs: 1,
    pageDelayMs: 0,
    fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), (init?.headers ?? {}) as Record<string, string>)) as typeof fetch,
    ...extra,
  };
}

/** The product from the DropbazarBD docs (Product Response). */
const blouse = {
  id: 42,
  title: "Half Silk Blouse",
  thumbnail: "https://cdn.test/blouse.webp",
  price: 420,
  suggested_price: 620,
  stock: true,
  categories: [{ id: 5, name: "Blouse" }],
  variants: [{ id: 9, unit: "Size", attribute: "38", price: 420, stock: true }],
};

test("reads the product from the docs", () => {
  const n = normalizeDropbazarProduct(blouse)!;
  assert.equal(n.supplierProductId, 42);
  assert.equal(n.name, "Half Silk Blouse");
  assert.equal(n.costPrice, 420);
  assert.equal(n.suggestedPrice, 620);
  assert.equal(n.stockAvailable, true);
  assert.equal(n.supplierCategoryId, 5);
  assert.equal(n.categoryName, "Blouse");
  assert.deepEqual(n.namedVariants, [{ id: 9, name: "Size", value: "38", inStock: true }]);
  assert.deepEqual(n.imagePaths, ["https://cdn.test/blouse.webp"]);
});

test("skips a record without an id or a title", () => {
  assert.equal(normalizeDropbazarProduct({ title: "x" }), null);
  assert.equal(normalizeDropbazarProduct({ id: 1 }), null);
});

test("the highest option price counts as the cost, so a margin is never overstated", () => {
  const n = normalizeDropbazarProduct({ ...blouse, variants: [{ id: 1, unit: "Size", attribute: "M", price: 420, stock: true }, { id: 2, unit: "Size", attribute: "XXL", price: 470, stock: true }] })!;
  assert.equal(n.costPrice, 470);
});

test("stock: product flag, option flags, and an all-options-out product", () => {
  assert.equal(normalizeDropbazarProduct({ ...blouse, stock: false })!.stockAvailable, false);
  assert.equal(normalizeDropbazarProduct({ ...blouse, variants: [{ id: 1, unit: "Size", attribute: "M", stock: false }, { id: 2, unit: "Size", attribute: "L", stock: true }] })!.stockAvailable, true);
  assert.equal(normalizeDropbazarProduct({ ...blouse, variants: [{ id: 1, unit: "Size", attribute: "M", stock: false }, { id: 2, unit: "Size", attribute: "L", stock: false }] })!.stockAvailable, false);
  assert.equal(normalizeDropbazarProduct({ ...blouse, stock: undefined, variants: [] })!.stockAvailable, null);
  assert.equal(toStockFlag(0), false);
  assert.equal(toStockFlag("In Stock"), true);
  assert.equal(toStockFlag("whatever"), null);
});

test("picks up a gallery and a description when the list happens to carry them", () => {
  const n = normalizeDropbazarProduct({ ...blouse, gallery: ["https://cdn.test/a.webp", { url: "https://cdn.test/blouse.webp" }, { image: "https://cdn.test/b.webp" }], description: " Soft silk " })!;
  assert.deepEqual(n.imagePaths, ["https://cdn.test/blouse.webp", "https://cdn.test/a.webp", "https://cdn.test/b.webp"]);
  assert.equal(n.descriptionHtml, "Soft silk");
});

test("with several categories, the first one named in the config wins", () => {
  const n = normalizeDropbazarProduct({ ...blouse, categories: [{ id: 5, name: "Blouse" }, { id: 2, name: "Women" }] })!;
  assert.equal(n.supplierCategoryId, 5);
  assert.equal(chooseDropbazarCategory(n, {}).supplierCategoryId, 5);
  const named = chooseDropbazarCategory(n, { "2": "Women's Fashion" });
  assert.equal(named.supplierCategoryId, 2);
  assert.equal(named.categoryName, "Women");
  assert.equal(feedCategoryNames([n]).get(2), "Women");
});

test("finds the product list in the usual places", () => {
  assert.equal(extractDropbazarItems({ success: true, data: [{ id: 1 }] }).shape, "data[]");
  assert.equal(extractDropbazarItems({ success: true, data: { data: [{ id: 1 }], last_page: 3 } }).shape, "data.data[]");
  assert.equal(extractDropbazarItems({ success: true, data: { items: [{ id: 1 }, { id: 2 }] } }).items.length, 2);
  assert.equal(extractDropbazarItems({ success: true, data: { products: [{ id: 1 }] } }).shape, "data.products[]");
  assert.equal(extractDropbazarItems({ nothing: true }).items.length, 0);
});

test("finds the page count in the usual places", () => {
  assert.equal(extractDropbazarPaging({ data: [], meta: { last_page: 7 } }, 100).lastPage, 7);
  assert.equal(extractDropbazarPaging({ data: { data: [], last_page: 4 } }, 100).lastPage, 4);
  assert.equal(extractDropbazarPaging({ data: [], pagination: { total: 250, per_page: 100 } }, 100).lastPage, 3);
  assert.equal(extractDropbazarPaging({ data: { total: 101 } }, 100).lastPage, 2);
  assert.equal(extractDropbazarPaging({ data: [] }, 100).lastPage, null);
  assert.equal(extractDropbazarPaging({ data: [], links: { next: null } }, 100).endReached, true);
  assert.equal(extractDropbazarPaging({ data: [], links: { next: "https://x?page=2" } }, 100).endReached, false);
});

test("reads every page with the bearer token and a per_page of 100", async () => {
  const seen: string[] = [];
  const result = await fetchAllDropbazarProducts(
    cfg((url, headers) => {
      assert.equal(headers.Authorization, "Bearer tok");
      seen.push(url);
      return url.endsWith("page=1") ? json({ success: true, data: [{ id: 1 }, { id: 2 }], meta: { last_page: 2 } }) : json({ success: true, data: [{ id: 3 }], meta: { last_page: 2 } });
    }),
  );
  assert.equal(result.products.length, 3);
  assert.equal(result.complete, true);
  assert.ok(seen[0].includes("per_page=100"));
  assert.equal(seen.length, 2);
});

test("stops on an empty page when the page count is unknown", async () => {
  const result = await fetchAllDropbazarProducts(cfg((url) => (url.endsWith("page=1") ? json({ success: true, data: [{ id: 1 }] }) : json({ success: true, data: [] }))));
  assert.equal(result.products.length, 1);
  assert.equal(result.complete, true);
});

test("does not trust a short page as the last one (the API may cap per_page below what was asked)", async () => {
  let calls = 0;
  const result = await fetchAllDropbazarProducts(cfg((url) => (calls++, url.endsWith("page=1") ? json({ success: true, data: [{ id: 1 }] }) : url.endsWith("page=2") ? json({ success: true, data: [{ id: 2 }] }) : json({ success: true, data: [] }))));
  assert.equal(result.products.length, 2);
  assert.equal(calls, 3);
});

test("an API that ignores the page number does not loop, and is marked incomplete", async () => {
  const result = await fetchAllDropbazarProducts(cfg(() => json({ success: true, data: [{ id: 1 }, { id: 2 }] })));
  assert.equal(result.products.length, 2);
  assert.equal(result.complete, false);
  assert.match(result.error ?? "", /ignore the page number/);
});

test("retries a 429 and a server error, then succeeds", async () => {
  let calls = 0;
  const result = await fetchAllDropbazarProducts(
    cfg(() => {
      calls++;
      if (calls === 1) return new Response("slow down", { status: 429, headers: { "retry-after": "0" } });
      if (calls === 2) return new Response("oops", { status: 500 });
      return json({ success: true, data: [{ id: 1 }], meta: { last_page: 1 } });
    }),
  );
  assert.equal(result.products.length, 1);
  assert.equal(calls, 3);
});

test("a rejected key fails fast and says what to check", async () => {
  let calls = 0;
  await assert.rejects(fetchAllDropbazarProducts(cfg(() => (calls++, new Response("no", { status: 401 })))), /401.*API key/);
  assert.equal(calls, 1);
  await assert.rejects(fetchAllDropbazarProducts(cfg(() => new Response("no", { status: 403 }))), /catalog:read.*approved/);
});

test("success=false is an error, not an empty catalog", async () => {
  await assert.rejects(fetchAllDropbazarProducts(cfg(() => json({ success: false, message: "Account suspended" }))), /Account suspended/);
});

test("a failure after page 1 returns partial data marked incomplete", async () => {
  const result = await fetchAllDropbazarProducts(cfg((url) => (url.endsWith("page=1") ? json({ success: true, data: [{ id: 1 }], meta: { last_page: 3 } }) : new Response("down", { status: 503 })), { retryBaseMs: 1 }));
  assert.equal(result.products.length, 1);
  assert.equal(result.complete, false);
  assert.match(result.error ?? "", /503/);
});

test("a dropbazar product prices like any other: cost from price, base from suggested_price, slug tagged", () => {
  const ctx: PrepareContext = { categoryIds: new Map([[5, 10]]), rules: new Map(), variantLabels: {}, activeStatuses: null, maxImages: 4, policy: DEFAULT_POLICY, slugTag: "db" };
  const p = prepareProduct(normalizeDropbazarProduct(blouse)!, ctx);
  assert.equal(p.row.cost_price, 420);
  assert.equal(p.row.selling_price, 609); // 620 - 10, rounded down to end in 9
  assert.ok(p.row.compare_at_price !== null && p.row.compare_at_price > 609);
  assert.equal(p.row.in_stock, true);
  assert.equal(p.row.is_discontinued, false);
  assert.equal(p.candidateSlug, "half-silk-blouse-db42");
  assert.deepEqual(p.variants, [{ supplier_variant_id: 9, supplier_attribute_id: null, option_name: "Size", option_value: "38", in_stock: true }]);
  assert.equal(p.row.category_id, 10);
});

test("a Bengali-only title still gets a usable slug", () => {
  const ctx: PrepareContext = { categoryIds: new Map(), rules: new Map(), variantLabels: {}, activeStatuses: null, maxImages: 4, policy: DEFAULT_POLICY, slugTag: "db" };
  assert.equal(prepareProduct(normalizeDropbazarProduct({ ...blouse, title: "হাফ সিল্ক ব্লাউজ" })!, ctx).candidateSlug, "product-db42");
});

test("an out-of-stock option is kept as out of stock", () => {
  const ctx: PrepareContext = { categoryIds: new Map(), rules: new Map(), variantLabels: {}, activeStatuses: null, maxImages: 4, policy: DEFAULT_POLICY };
  const p = prepareProduct(normalizeDropbazarProduct({ ...blouse, variants: [{ id: 1, unit: "Size", attribute: "M", stock: false }, { id: 2, unit: "Size", attribute: "L", stock: true }] })!, ctx);
  assert.deepEqual(p.variants.map((v) => v.in_stock), [false, true]);
});

test("shapes are described without values", () => {
  assert.deepEqual(describeShape({ id: 1, title: "x", variants: [{ id: 9, price: 4 }], note: null }), { id: "number", title: "string", variants: [{ id: "number", price: "number" }], note: "null" });
});

test("the probe reports failures as text and never throws", async () => {
  const lines = await probeDropbazar(
    cfg((url) => (url.includes("/wallet") ? new Response("no", { status: 403 }) : json({ success: true, data: { id: 1, secret_value: "abc" } }))),
    [1, 2, 3],
  );
  assert.equal(lines.length, 4); // two sample products, categories, wallet
  assert.ok(lines[0].startsWith("GET /products/1: ok"));
  assert.ok(!lines.join("\n").includes("abc"));
  assert.match(lines[3], /FAILED.*403/);
});
