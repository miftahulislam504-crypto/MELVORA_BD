import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { addToCartParams, initiateCheckoutParams, purchaseParams, track, trackOnce, validCloudflareToken, validPixelId, viewContentParams } from "./analytics";

const g = globalThis as unknown as Record<string, unknown>;
afterEach(() => {
  delete g.window;
  delete g.sessionStorage;
});

test("only a plain numeric pixel id or a 32-hex token is accepted (they are written into a script)", () => {
  assert.equal(validPixelId("1234567890123456"), "1234567890123456");
  assert.equal(validPixelId(" 12345678 "), "12345678");
  for (const bad of [undefined, "", "1234567", "abc12345678", "123'); alert(1);//", "1".repeat(21), "12345678 90"]) assert.equal(validPixelId(bad), null, String(bad));
  assert.equal(validCloudflareToken("0123456789abcdef0123456789ABCDEF"), "0123456789abcdef0123456789ABCDEF");
  for (const bad of [undefined, "", "xyz", "0123456789abcdef0123456789abcdeg", "0".repeat(31)]) assert.equal(validCloudflareToken(bad), null, String(bad));
});

test("event payloads hold ids, counts and money only", () => {
  assert.deepEqual(viewContentParams({ id: "p1", name: "Plain Tee", price: 549 }), { content_ids: ["p1"], content_name: "Plain Tee", content_type: "product", value: 549, currency: "BDT" });
  assert.equal(viewContentParams({ id: "p1", name: "x".repeat(300), price: 1 }).content_name.length, 120);
  assert.deepEqual(addToCartParams("p1", 549, 2), { content_ids: ["p1"], content_type: "product", num_items: 2, value: 1098, currency: "BDT" });
  assert.deepEqual(addToCartParams("p1", undefined, 3), { content_ids: ["p1"], content_type: "product", num_items: 3 });
  assert.deepEqual(initiateCheckoutParams([{ productId: "a", quantity: 2 }, { productId: "b", quantity: 1 }, { productId: "a", quantity: 1 }]), { content_ids: ["a", "b"], content_type: "product", num_items: 4 });
  assert.deepEqual(purchaseParams({ total: 1234, itemCount: 3 }), { value: 1234, currency: "BDT", num_items: 3 });
  const everything = JSON.stringify([purchaseParams({ total: 1, itemCount: 1, phone: "01711111111", district: "Dhaka" } as never), initiateCheckoutParams([{ productId: "a", quantity: 1 }])]);
  assert.ok(!everything.includes("0171") && !everything.includes("Dhaka"), "no personal data in events");
});

test("track does nothing without a pixel and never throws", () => {
  assert.doesNotThrow(() => track("Purchase", { value: 1 }));
  g.window = { fbq: () => { throw new Error("pixel broke"); } };
  assert.doesNotThrow(() => track("Purchase", { value: 1 }));
});

test("track calls fbq with the event name and payload", () => {
  const calls: unknown[][] = [];
  g.window = { fbq: (...args: unknown[]) => calls.push(args) };
  track("AddToCart", { num_items: 1 });
  assert.deepEqual(calls, [["track", "AddToCart", { num_items: 1 }]]);
});

test("trackOnce sends an event once per key in a tab, and still sends if storage is blocked", () => {
  const calls: unknown[][] = [];
  const store = new Map<string, string>();
  g.window = { fbq: (...args: unknown[]) => calls.push(args) };
  g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  trackOnce("purchase:MSB-1001", "Purchase", { value: 1 });
  trackOnce("purchase:MSB-1001", "Purchase", { value: 1 });
  trackOnce("purchase:MSB-1002", "Purchase", { value: 2 });
  assert.equal(calls.length, 2);
  g.sessionStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  trackOnce("purchase:MSB-1003", "Purchase", { value: 3 });
  assert.equal(calls.length, 3);
});
