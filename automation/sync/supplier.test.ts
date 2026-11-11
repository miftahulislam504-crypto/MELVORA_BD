import assert from "node:assert/strict";
import { test } from "node:test";
import { extractLastPage, extractProducts, fetchAllProducts, type SupplierConfig } from "./supplier";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function cfg(handler: (url: string, headers: Record<string, string>) => Response): SupplierConfig {
  return {
    baseUrl: "https://supplier.test/api/reseller",
    apiKey: "k",
    secretKey: "s",
    retryBaseMs: 1,
    fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), (init?.headers ?? {}) as Record<string, string>)) as typeof fetch,
  };
}

test("reads all pages using last_page and sends the auth headers", async () => {
  const seen: string[] = [];
  const result = await fetchAllProducts(
    cfg((url, headers) => {
      assert.equal(headers["api-key"], "k");
      assert.equal(headers["secret-key"], "s");
      seen.push(url);
      return url.endsWith("page=1") ? json({ status: 200, last_page: 2, products: [{ id: 1 }, { id: 2 }] }) : json({ status: 200, last_page: 2, products: [{ id: 3 }] });
    }),
  );
  assert.equal(result.products.length, 3);
  assert.equal(result.pagesFetched, 2);
  assert.equal(result.complete, true);
  assert.equal(seen.length, 2);
});

test("stops on an empty page when last_page is not provided", async () => {
  const result = await fetchAllProducts(cfg((url) => (url.endsWith("page=1") ? json({ status: 200, products: [{ id: 1 }] }) : json({ status: 200, products: [] }))));
  assert.equal(result.products.length, 1);
  assert.equal(result.complete, true);
});

test("retries a server error and then succeeds", async () => {
  let calls = 0;
  const result = await fetchAllProducts(cfg(() => (++calls === 1 ? new Response("oops", { status: 500 }) : json({ status: 200, last_page: 1, products: [{ id: 1 }] }))));
  assert.equal(result.products.length, 1);
  assert.equal(calls, 2);
});

test("fails fast on rejected credentials", async () => {
  let calls = 0;
  await assert.rejects(fetchAllProducts(cfg(() => (calls++, new Response("no", { status: 401 })))), /401/);
  assert.equal(calls, 1);
});

test("a failure after page 1 returns partial data marked incomplete", async () => {
  const result = await fetchAllProducts(cfg((url) => (url.endsWith("page=1") ? json({ status: 200, last_page: 3, products: [{ id: 1 }] }) : new Response("down", { status: 503 }))));
  assert.equal(result.products.length, 1);
  assert.equal(result.complete, false);
  assert.match(result.error ?? "", /503/);
});

test("understands a paginator-style body", () => {
  const body = { status: 200, products: { data: [{ id: 1 }], last_page: 4 } };
  assert.equal(extractProducts(body).items.length, 1);
  assert.equal(extractLastPage(body), 4);
  assert.equal(extractLastPage({ meta: { last_page: "9" } }), 9);
  assert.equal(extractLastPage({}), null);
});
