import { location_, pushed } from "./setup";
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Analytics from "../../src/components/Analytics";
import CheckoutForm from "../../src/components/CheckoutForm";
import OrderSuccess from "../../src/components/OrderSuccess";
import ProductPurchase from "../../src/components/ProductPurchase";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const CF = "0123456789abcdef0123456789abcdef";
type Call = unknown[];
let fbq: Call[] = [];

const setEnv = (pixel?: string, cf?: string) => {
  if (pixel === undefined) delete process.env.NEXT_PUBLIC_META_PIXEL_ID; else process.env.NEXT_PUBLIC_META_PIXEL_ID = pixel;
  if (cf === undefined) delete process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN; else process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN = cf;
};

globalThis.fetch = (async (url: string, init?: RequestInit) => {
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (url === "/api/cart/validate") {
    return new Response(JSON.stringify({ ok: true, lines: body.items.map((i: { productId: string; variantIds: number[] }) => ({ key: `${i.productId}:${i.variantIds.join(",")}`, productId: i.productId, status: "ok", name: "Plain Tee", slug: "plain-tee", image: null, unitPrice: 549, compareAt: null, variantLabel: null })) }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return new Response("{}", { status: 404 });
}) as typeof fetch;

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); pushed.length = 0; fbq = []; location_.path = "/";
  setEnv(undefined, undefined);
  (window as unknown as { fbq?: unknown }).fbq = (...args: Call) => fbq.push(args);
});
afterEach(() => { cleanup(); delete (window as unknown as { fbq?: unknown }).fbq; setEnv(undefined, undefined); });

test("analytics: with nothing configured, nothing is added to the page", () => {
  const { container } = render(<Analytics />);
  assert.equal(container.innerHTML, "");
});

test("analytics: the pixel and the Cloudflare beacon appear when configured", () => {
  setEnv("1234567890123456", CF);
  const { container } = render(<Analytics />);
  const pixel = container.querySelector("script#meta-pixel");
  assert.ok(pixel, "pixel script");
  assert.ok(pixel!.innerHTML.includes("fbq('init','1234567890123456')") && pixel!.innerHTML.includes("https://connect.facebook.net/en_US/fbevents.js"));
  const beacon = container.querySelector('script[src="https://static.cloudflareinsights.com/beacon.min.js"]');
  assert.ok(beacon, "beacon script");
  assert.deepEqual(JSON.parse(beacon!.getAttribute("data-cf-beacon") ?? "{}"), { token: CF });
});

test("analytics: a pixel id or token with anything but digits or hex is ignored (it is written into a script)", () => {
  setEnv("123'); alert(1);//", "not-a-token");
  const { container } = render(<Analytics />);
  assert.equal(container.innerHTML, "");
});

test("analytics: nothing is loaded or counted on the admin pages", () => {
  setEnv("1234567890123456", CF);
  location_.path = "/admin/orders";
  const { container, rerender } = render(<Analytics />);
  assert.equal(container.innerHTML, "");
  location_.path = "/admin/products";
  rerender(<Analytics />);
  assert.equal(fbq.length, 0);
});

test("analytics: moving to another page is counted as a page view, the first page is left to the pixel itself", () => {
  setEnv("1234567890123456");
  const { rerender } = render(<Analytics />);
  assert.equal(fbq.length, 0);
  location_.path = "/shop";
  rerender(<Analytics />);
  assert.deepEqual(fbq, [["track", "PageView"]]);
  rerender(<Analytics />);
  assert.equal(fbq.length, 1, "same page again: no extra view");
});

test("events: Add to Cart reports the product, the quantity and the value, and nothing personal", () => {
  render(<ProductPurchase productId={A} price={549} inStock variants={[]} />);
  fireEvent.click(screen.getByLabelText("Increase quantity of this product"));
  fireEvent.click(screen.getByText("Add to Cart"));
  assert.deepEqual(fbq, [["track", "AddToCart", { content_ids: [A], content_type: "product", num_items: 2, value: 1098, currency: "BDT" }]]);
});

test("events: Buy Now reports Add to Cart too, a blocked add (missing option) reports nothing", () => {
  const variants = [{ id: 101, option_name: "Size", option_value: "42", in_stock: true }] as never;
  render(<ProductPurchase productId={B} price={1299} inStock variants={variants} />);
  fireEvent.click(screen.getByText("Add to Cart"));
  assert.equal(fbq.length, 0, "no option chosen: nothing is added, nothing is reported");
  fireEvent.click(screen.getByText("42"));
  fireEvent.click(screen.getByText("Buy Now"));
  assert.equal(fbq.length, 1);
  assert.equal((fbq[0][2] as { value: number }).value, 1299);
  assert.deepEqual(pushed, ["/checkout"]);
});

test("events: an out-of-stock product reports nothing", () => {
  render(<ProductPurchase productId={A} price={549} inStock={false} variants={[]} />);
  fireEvent.click(screen.getByText("Add to Cart"));
  assert.equal(fbq.length, 0);
});

test("events: checkout reports one InitiateCheckout per visit with counts only", async () => {
  localStorage.setItem("msb-cart-v1", JSON.stringify([{ productId: A, variantIds: [], quantity: 2 }]));
  render(<CheckoutForm />);
  await waitFor(() => assert.equal(fbq.length, 1));
  assert.deepEqual(fbq[0], ["track", "InitiateCheckout", { content_ids: [A], content_type: "product", num_items: 2 }]);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(fbq.length, 1, "not again while the page stays open");
});

test("events: an empty cart does not report a checkout", async () => {
  render(<CheckoutForm />);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(fbq.length, 0);
});

test("events: the confirmation page reports the purchase once, even when it is opened again", async () => {
  sessionStorage.setItem("msb-last-order", JSON.stringify({ orderNo: "MSB-1001", total: 2457, phone: "01712345678", district: "Dhaka", itemCount: 3 }));
  const first = render(<OrderSuccess />);
  await waitFor(() => assert.equal(fbq.length, 1));
  assert.deepEqual(fbq[0], ["track", "Purchase", { value: 2457, currency: "BDT", num_items: 3 }]);
  assert.ok(!JSON.stringify(fbq).includes("0171") && !JSON.stringify(fbq).includes("Dhaka"), "no phone or district in the event");
  first.unmount();
  render(<OrderSuccess />);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(fbq.length, 1, "reloading the thank-you page does not count the order twice");
  cleanup();
  sessionStorage.setItem("msb-last-order", JSON.stringify({ orderNo: "MSB-1002", total: 600, phone: "01712345678", district: "Dhaka", itemCount: 1 }));
  render(<OrderSuccess />);
  await waitFor(() => assert.equal(fbq.length, 2));
});

test("events: with no pixel on the page, nothing breaks", async () => {
  delete (window as unknown as { fbq?: unknown }).fbq;
  render(<ProductPurchase productId={A} price={549} inStock variants={[]} />);
  fireEvent.click(screen.getByText("Add to Cart"));
  assert.match(screen.getByRole("status").textContent ?? "", /Added to your cart/);
});
