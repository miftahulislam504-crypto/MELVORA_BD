import assert from "node:assert/strict";
import { test } from "node:test";
import { createAdapter } from "./adapter";
import {
  DropbazarClient,
  extractDetail,
  extractItems,
  extractPaging,
  fetchDropbazarDetail,
  fetchDropbazarProducts,
  formatSince,
  mergeDetail,
  normalizeDropbazarProduct,
  readStock,
  withUpdatedAt,
  type DropbazarConfig,
} from "./dropbazar";
import { hoodie } from "./fixtures";
import { normalizeProduct } from "./normalize";
import { prepareProduct, type PrepareContext } from "./prepare";
import { DEFAULT_POLICY } from "./pricing";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

interface Call {
  url: URL;
  headers: Record<string, string>;
  at: number;
}

function setup(handler: (call: Call) => Response, extra: Partial<DropbazarConfig> = {}) {
  const calls: Call[] = [];
  const cfg: DropbazarConfig = {
    baseUrl: "https://supplier.test/api/v1/",
    token: "tok-123",
    minGapMs: 0,
    retryBaseMs: 1,
    ...extra,
    fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const call = { url: new URL(String(input)), headers: (init?.headers ?? {}) as Record<string, string>, at: Date.now() };
      calls.push(call);
      return handler(call);
    }) as typeof fetch,
  };
  return { cfg, client: new DropbazarClient(cfg), calls };
}

/** The documented sample (Half Silk Blouse), with the fields the docs list for a product. */
const blouse = {
  id: 42,
  title: "Half Silk Blouse",
  thumbnail: "https://cdn.supplier.test/p/42.jpg",
  price: 420,
  suggested_price: 620,
  stock: true,
  categories: [{ id: 5, name: "Blouse" }],
  variants: [{ id: 9, unit: "Size", attribute: "38", price: 420, stock: true }],
};

// ------------------------------------------------------------ fetching

test("sends the bearer token, 100 per page and no updated_since on a full read", async () => {
  const { cfg, client, calls } = setup(() => json({ success: true, data: [blouse], meta: { last_page: 1 } }));
  const result = await fetchDropbazarProducts(client, cfg);
  assert.equal(result.products.length, 1);
  assert.equal(result.complete, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers.Authorization, "Bearer tok-123");
  assert.equal(calls[0].headers.Accept, "application/json");
  assert.equal(calls[0].url.pathname, "/api/v1/products");
  assert.equal(calls[0].url.searchParams.get("per_page"), "100");
  assert.equal(calls[0].url.searchParams.get("page"), "1");
  assert.equal(calls[0].url.searchParams.has("updated_since"), false);
});

test("an incremental read sends updated_since, correctly encoded", async () => {
  const { cfg, client, calls } = setup(() => json({ success: true, data: [], meta: { last_page: 1 } }));
  const since = formatSince(new Date("2026-11-15T08:30:00.123Z"));
  assert.equal(since, "2026-11-15T08:30:00+00:00");
  const result = await fetchDropbazarProducts(client, cfg, { updatedSince: since });
  assert.equal(result.complete, true);
  assert.equal(result.products.length, 0);
  assert.equal(calls[0].url.searchParams.get("updated_since"), since); // "+" survives the round trip
  assert.match(calls[0].url.search, /updated_since=2026-11-15T08%3A30%3A00%2B00%3A00/);
});

test("reads every page by meta.last_page", async () => {
  const { cfg, client, calls } = setup((c) => {
    const page = Number(c.url.searchParams.get("page"));
    return json({ success: true, data: [{ id: page * 10 }, { id: page * 10 + 1 }], meta: { current_page: page, last_page: 3 } });
  });
  const result = await fetchDropbazarProducts(client, cfg);
  assert.equal(result.products.length, 6);
  assert.equal(result.pagesFetched, 3);
  assert.equal(result.lastPage, 3);
  assert.equal(result.complete, true);
  assert.equal(calls.length, 3);
});

test("with no page count it follows links.next, then stops", async () => {
  const { cfg, client, calls } = setup((c) => {
    const page = Number(c.url.searchParams.get("page"));
    return json({ success: true, data: [{ id: page }], links: { next: page < 2 ? "https://x/next" : null } });
  });
  const result = await fetchDropbazarProducts(client, cfg);
  assert.equal(result.products.length, 2);
  assert.equal(result.complete, true);
  assert.equal(calls.length, 2);
});

test("with no paging information at all it stops on the first empty page", async () => {
  const { cfg, client } = setup((c) => json({ success: true, data: c.url.searchParams.get("page") === "1" ? [{ id: 1 }] : [] }));
  const result = await fetchDropbazarProducts(client, cfg);
  assert.equal(result.products.length, 1);
  assert.equal(result.complete, true);
});

test("the same product on two pages is counted once", async () => {
  const { cfg, client } = setup((c) => json({ success: true, data: [{ id: 1 }, { id: Number(c.url.searchParams.get("page")) + 1 }], meta: { last_page: 2 } }));
  const result = await fetchDropbazarProducts(client, cfg);
  assert.deepEqual(result.products.map((p) => p.id).sort(), [1, 2, 3]);
});

test("a failure after page 1 returns partial data marked incomplete", async () => {
  const { cfg, client } = setup((c) => (c.url.searchParams.get("page") === "1" ? json({ success: true, data: [{ id: 1 }], meta: { last_page: 3 } }) : new Response("down", { status: 503 })));
  const result = await fetchDropbazarProducts(client, cfg);
  assert.equal(result.products.length, 1);
  assert.equal(result.complete, false);
  assert.match(result.error ?? "", /503/);
});

test("rate limit (429) is retried, honouring the pause, then succeeds", async () => {
  let n = 0;
  const { cfg, client, calls } = setup(() => (++n === 1 ? json({ success: false, message: "Too Many Attempts." }, 429, { "retry-after": "0" }) : json({ success: true, data: [{ id: 1 }], meta: { last_page: 1 } })));
  const result = await fetchDropbazarProducts(client, cfg);
  assert.equal(result.products.length, 1);
  assert.equal(calls.length, 2);
});

test("a rejected token fails at once and says why", async () => {
  const { cfg, client, calls } = setup(() => json({ success: false, message: "Account not approved" }, 403));
  await assert.rejects(fetchDropbazarProducts(client, cfg), /403.*Account not approved/);
  assert.equal(calls.length, 1);
});

test("success:false in a 200 body is an error, not an empty catalog", async () => {
  const { cfg, client } = setup(() => json({ success: false, message: "Invalid updated_since" }));
  await assert.rejects(fetchDropbazarProducts(client, cfg, { updatedSince: "bad" }), /Invalid updated_since/);
});

test("requests are spaced out to stay under 60 a minute", async () => {
  const { cfg, client, calls } = setup((c) => json({ success: true, data: [{ id: Number(c.url.searchParams.get("page")) }], meta: { last_page: 3 } }), { minGapMs: 40 });
  await fetchDropbazarProducts(client, cfg);
  assert.equal(calls.length, 3);
  assert.ok(calls[1].at - calls[0].at >= 35, `gap was ${calls[1].at - calls[0].at}ms`);
  assert.ok(calls[2].at - calls[1].at >= 35, `gap was ${calls[2].at - calls[1].at}ms`);
});

test("understands the usual response shapes and paging fields", () => {
  assert.equal(extractItems({ data: [{ id: 1 }] }).shape, "data[]");
  assert.equal(extractItems({ data: { data: [{ id: 1 }], last_page: 4 } }).shape, "data.data[]");
  assert.equal(extractItems({ products: [{ id: 1 }] }).shape, "products[]");
  assert.equal(extractItems({ nothing: true }).items.length, 0);
  assert.equal(extractPaging({ data: { data: [], last_page: 4 } }, 100).lastPage, 4);
  assert.equal(extractPaging({ meta: { last_page: "9" } }, 100).lastPage, 9);
  assert.equal(extractPaging({ meta: { total: 250, per_page: 100 } }, 100).lastPage, 3);
  assert.equal(extractPaging({ meta: { total: 0 } }, 100).lastPage, 1);
  assert.equal(extractPaging({}, 100).lastPage, null);
  assert.equal(extractPaging({ links: { next: null } }, 100).hasNext, false);
});

test("detail: unwraps data, returns null on 404, throws on other errors", async () => {
  const ok = setup(() => json({ success: true, data: { ...blouse, description: "Soft" } }));
  assert.equal((await fetchDropbazarDetail(ok.client, 42))?.description, "Soft");
  assert.equal(ok.calls[0].url.pathname, "/api/v1/products/42");
  const gone = setup(() => json({ success: false, message: "Not found" }, 404));
  assert.equal(await fetchDropbazarDetail(gone.client, 1), null);
  const broken = setup(() => json({ success: false, message: "no" }, 403));
  await assert.rejects(fetchDropbazarDetail(broken.client, 1), /403/);
  assert.deepEqual(extractDetail({ data: { product: { id: 3 } } }), { id: 3 });
  assert.equal(extractDetail({ nothing: 1 }), null);
});

// ------------------------------------------------------------ normalizing

test("maps the documented product: price is our cost, suggested_price is the base", () => {
  const n = normalizeDropbazarProduct(blouse);
  assert.ok(n);
  assert.equal(n.supplierProductId, 42);
  assert.equal(n.name, "Half Silk Blouse");
  assert.equal(n.costPrice, 420);
  assert.equal(n.suggestedPrice, 620);
  assert.equal(n.supplierCategoryId, 5);
  assert.equal(n.categoryName, "Blouse");
  assert.equal(n.stockAvailable, true);
  assert.deepEqual(n.imagePaths, ["https://cdn.supplier.test/p/42.jpg"]);
  assert.deepEqual(n.namedVariants, [{ id: 9, name: "Size", value: "38", inStock: true }]);
  assert.equal(n.descriptionHtml, null);
});

test("a missing suggested_price stays missing (it is not replaced by the cost)", () => {
  assert.equal(normalizeDropbazarProduct({ ...blouse, suggested_price: null })?.suggestedPrice, null);
  assert.equal(normalizeDropbazarProduct({ ...blouse, suggested_price: 0 })?.suggestedPrice, null);
  assert.equal(normalizeDropbazarProduct({ ...blouse, suggested_price: "620" })?.suggestedPrice, 620);
});

test("cost falls back to the cheapest variant only when the product has no price", () => {
  const variants = [{ id: 1, unit: "Size", attribute: "S", price: 500, stock: true }, { id: 2, unit: "Size", attribute: "L", price: 450, stock: true }];
  assert.equal(normalizeDropbazarProduct({ ...blouse, price: null, variants })?.costPrice, 450);
  assert.equal(normalizeDropbazarProduct({ ...blouse, price: 420, variants })?.costPrice, 420);
});

test("rejects rows without an id or a title", () => {
  assert.equal(normalizeDropbazarProduct({ title: "x" }), null);
  assert.equal(normalizeDropbazarProduct({ id: 5 }), null);
});

test("stock: boolean flag, words and numbers; all variants out means out", () => {
  assert.equal(readStock(true), true);
  assert.equal(readStock(false), false);
  assert.equal(readStock(0), false);
  assert.equal(readStock(3), true);
  assert.equal(readStock("out of stock"), false);
  assert.equal(readStock("maybe"), null);
  assert.equal(readStock(undefined), null);
  const out = [{ id: 1, unit: "Size", attribute: "S", stock: false }, { id: 2, unit: "Size", attribute: "M", stock: false }];
  assert.equal(normalizeDropbazarProduct({ ...blouse, stock: true, variants: out })?.stockAvailable, false);
  const mixed = [out[0], { id: 3, unit: "Size", attribute: "L", stock: true }];
  assert.equal(normalizeDropbazarProduct({ ...blouse, stock: true, variants: mixed })?.stockAvailable, true);
  assert.equal(normalizeDropbazarProduct({ ...blouse, stock: undefined, variants: mixed })?.stockAvailable, true);
});

test("gallery after the thumbnail, no duplicates; plain text description becomes paragraphs", () => {
  const n = normalizeDropbazarProduct({
    ...blouse,
    images: ["https://cdn.supplier.test/p/42.jpg", "https://cdn.supplier.test/p/42-b.jpg", { url: "https://cdn.supplier.test/p/42-c.jpg" }],
    description: "Soft & light\nSecond line\n\nSecond paragraph <3",
  });
  assert.ok(n);
  assert.deepEqual(n.imagePaths, ["https://cdn.supplier.test/p/42.jpg", "https://cdn.supplier.test/p/42-b.jpg", "https://cdn.supplier.test/p/42-c.jpg"]);
  assert.equal(n.descriptionHtml, "<p>Soft &amp; light<br>Second line</p><p>Second paragraph &lt;3</p>");
  assert.equal(normalizeDropbazarProduct({ ...blouse, description: "<ul><li>Silk</li></ul>" })?.descriptionHtml, "<ul><li>Silk</li></ul>");
});

test("a category given only by name still gets a stable id; an inactive flag is carried", () => {
  const a = normalizeDropbazarProduct({ id: 1, title: "A", categories: [{ name: "Saree" }] });
  const b = normalizeDropbazarProduct({ id: 2, title: "B", categories: [{ name: "Saree" }] });
  assert.ok(a && b && a.supplierCategoryId !== null);
  assert.equal(a.supplierCategoryId, b.supplierCategoryId);
  assert.equal(normalizeDropbazarProduct({ ...blouse, is_active: false })?.statusText, "inactive");
});

// ------------------------------------------------------------ shared pipeline

const ctx: PrepareContext = { categoryIds: new Map([[5, 50]]), rules: new Map(), variantLabels: {}, activeStatuses: null, maxImages: 4, policy: DEFAULT_POLICY };

test("pricing: suggested_price is the base, shown price ends in 9, cost stays private", () => {
  const p = prepareProduct(normalizeDropbazarProduct(blouse)!, ctx);
  assert.equal(p.row.cost_price, 420);
  assert.equal(p.row.suggested_price, 620);
  assert.equal(p.row.selling_price, 609); // 620 - 10, rounded down to end in 9
  assert.equal(p.row.category_id, 50);
  assert.equal(p.row.in_stock, true);
  assert.equal(p.row.is_discontinued, false);
});

test("pricing: a pricing rule on our cost wins over suggested_price, and no suggestion falls back to the default markup", () => {
  const withRule = prepareProduct(normalizeDropbazarProduct(blouse)!, { ...ctx, rules: new Map([[0, { markupPercent: 35, minMarginAmount: 60, roundingStep: 10 }]]) });
  assert.equal(withRule.row.selling_price, 559); // 420 * 1.35 = 567 -> 570 -> minus 10 = 560 -> 559
  const noSuggestion = prepareProduct(normalizeDropbazarProduct({ ...blouse, suggested_price: null })!, ctx);
  assert.equal(noSuggestion.row.selling_price, 539); // 420 * 1.30 = 546 -> 550 -> 540 -> 539
  assert.equal(noSuggestion.priceFixedBelowCost, false);
});

test("a suggested price below our cost is replaced, not sold at a loss", () => {
  const p = prepareProduct(normalizeDropbazarProduct({ ...blouse, suggested_price: 400 })!, ctx);
  assert.ok((p.row.selling_price ?? 0) > 420);
  assert.equal(p.priceFixedBelowCost, true);
});

test("variants keep their own names and their own stock", () => {
  const n = normalizeDropbazarProduct({ ...blouse, variants: [{ id: 9, unit: "Size", attribute: "38", stock: true }, { id: 10, unit: "Size", attribute: "40", stock: false }] })!;
  const p = prepareProduct(n, ctx);
  assert.deepEqual(p.variants.map((v) => [v.supplier_variant_id, v.option_name, v.option_value, v.in_stock]), [
    [9, "Size", "38", true],
    [10, "Size", "40", false],
  ]);
  assert.deepEqual(p.unmappedVariantIds, []);
});

test("Mohasagor products are unaffected: no in_stock key on their variants, so their hashes do not change", () => {
  const live = normalizeProduct({ id: 14, name: "Charger", sale_price: 490, price: 690, product_variants: [{ id: 33523, attribute: "Color", variant: "White" }] })!;
  const p = prepareProduct(live, { ...ctx, categoryIds: new Map() });
  assert.equal("in_stock" in p.variants[0], false);
  assert.ok(prepareProduct(normalizeProduct({ ...hoodie })!, { ...ctx, variantLabels: { "2": { name: "Size", value: "M" } } }).hash.length === 64);
});

test("list hash: stable, and changed by the supplier's updated_at", () => {
  const h = prepareProduct(normalizeDropbazarProduct(blouse)!, ctx).hash;
  assert.equal(withUpdatedAt(h, blouse), h);
  assert.equal(withUpdatedAt(h, { ...blouse, updated_at: "2026-11-01T00:00:00Z" }), withUpdatedAt(h, { ...blouse, updated_at: "2026-11-01T00:00:00Z" }));
  assert.notEqual(withUpdatedAt(h, { ...blouse, updated_at: "2026-11-01T00:00:00Z" }), withUpdatedAt(h, { ...blouse, updated_at: "2026-11-02T00:00:00Z" }));
  assert.notEqual(withUpdatedAt(h, { ...blouse, updated_at: "2026-11-01T00:00:00Z" }), h);
});

test("merging a detail: it wins, unless it is empty where the list row has a value", () => {
  const merged = mergeDetail(blouse, { id: 42, description: "Soft", images: ["a.jpg", "b.jpg"], price: 425, categories: [], thumbnail: null, variants: [{ id: 9, unit: "Size", attribute: "38", stock: false }] });
  assert.equal(merged.description, "Soft");
  assert.equal(merged.price, 425);
  assert.deepEqual(merged.categories, blouse.categories); // empty detail list does not erase the category
  assert.equal(merged.thumbnail, blouse.thumbnail);
  const n = normalizeDropbazarProduct(merged)!;
  assert.deepEqual(n.imagePaths, ["https://cdn.supplier.test/p/42.jpg", "a.jpg", "b.jpg"]);
  assert.equal(n.stockAvailable, false);
});

// ------------------------------------------------------------ adapter selection

function withEnv<T>(vars: Record<string, string | undefined>, fn: () => T): T {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("the dropbazar adapter needs its token and defaults to hidden new products with detail reads", () => {
  assert.throws(() => withEnv({ DROPBAZAR_API_TOKEN: undefined }, () => createAdapter("dropbazar")), /DROPBAZAR_API_TOKEN/);
  const a = withEnv({ DROPBAZAR_API_TOKEN: "t", DROPBAZAR_NEW_VISIBLE: undefined, DROPBAZAR_FETCH_DETAIL: undefined, DROPBAZAR_IMAGE_BASE_URL: undefined, DROPBAZAR_API_BASE_URL: undefined }, () => createAdapter("dropbazar"));
  assert.equal(a.slug, "dropbazar");
  assert.equal(a.newProductsVisible, false);
  assert.equal(a.incremental, true);
  assert.ok(a.detail);
  assert.equal(a.imageBase, "https://www.dropbazarbd.com");
  assert.equal(a.categoryConfig, "config/dropbazar-categories.json");
  const b = withEnv({ DROPBAZAR_API_TOKEN: "t", DROPBAZAR_NEW_VISIBLE: "true", DROPBAZAR_FETCH_DETAIL: "false" }, () => createAdapter("dropbazar"));
  assert.equal(b.newProductsVisible, true);
  assert.equal(b.detail, null);
});

test("the mohasagor adapter keeps its old behaviour; unknown suppliers are refused", () => {
  const m = withEnv({ SUPPLIER_API_KEY: "k", SUPPLIER_SECRET_KEY: "s", SUPPLIER_API_BASE_URL: undefined, SUPPLIER_IMAGE_BASE_URL: undefined, SUPPLIER_ACTIVE_STATUSES: "1,3" }, () => createAdapter("mohasagor"));
  assert.equal(m.incremental, false);
  assert.equal(m.newProductsVisible, true);
  assert.equal(m.detail, null);
  assert.equal(m.imageBase, "https://mohasagor.com.bd");
  assert.deepEqual([...(m.activeStatuses ?? [])], [1, 3]);
  assert.equal(m.categoryConfig, "config/categories.json");
  assert.equal(m.variantConfig, "config/variants.json");
  assert.throws(() => createAdapter("nope"), /cannot be synced/);
});
