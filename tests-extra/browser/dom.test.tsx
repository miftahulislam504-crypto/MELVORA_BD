import { pushed } from "./setup";
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ProductPurchase from "../../src/components/ProductPurchase";
import CartView from "../../src/components/CartView";
import CheckoutForm from "../../src/components/CheckoutForm";
import OrderSuccess from "../../src/components/OrderSuccess";
import TrackOrder from "../../src/components/TrackOrder";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const CART_KEY = "msb-cart-v1";

const products: Record<string, { name: string; slug: string; price: number; inStock: boolean }> = {
  [A]: { name: "Plain Tee", slug: "plain-tee", price: 549, inStock: true },
  [B]: { name: "Sneaker", slug: "sneaker", price: 1299, inStock: true },
  [C]: { name: "Sold Out Cap", slug: "cap", price: 299, inStock: false },
};

interface Call { url: string; body: any; headers: Record<string, string> }
let calls: Call[] = [];
let orderReply: () => { status: number; body: unknown } = () => ({ status: 201, body: { ok: true, orderNo: "MSB-1001", subtotal: 2397, shippingFee: 60, total: 2457, duplicate: false } });
let trackReply: () => { status: number; body: unknown } = () => ({ status: 404, body: { ok: false, error: { code: "not_found", message: "We could not find an order with those details." } } });

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

globalThis.fetch = (async (url: string, init?: RequestInit) => {
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  calls.push({ url, body, headers: (init?.headers ?? {}) as Record<string, string> });
  if (url === "/api/cart/validate") {
    return reply(200, { ok: true, lines: body.items.map((i: any) => {
      const p = products[i.productId];
      const key = `${i.productId}:${[...i.variantIds].sort((a: number, b: number) => a - b).join(",")}`;
      return { key, productId: i.productId, status: p.inStock ? "ok" : "out_of_stock", name: p.name, slug: p.slug, image: null, unitPrice: p.price, compareAt: null, variantLabel: i.variantIds.length ? "Colour: Black, Size: 42" : null };
    }) });
  }
  if (url === "/api/orders") { const r = orderReply(); return reply(r.status, r.body); }
  if (url === "/api/track") { const r = trackReply(); return reply(r.status, r.body); }
  return reply(404, {});
}) as typeof fetch;

const storedCart = () => JSON.parse(localStorage.getItem(CART_KEY) ?? "[]") as { productId: string; variantIds: number[]; quantity: number }[];
const seedCart = (lines: unknown[]) => localStorage.setItem(CART_KEY, JSON.stringify(lines));
const orderCalls = () => calls.filter((c) => c.url === "/api/orders");

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); pushed.length = 0; calls = []; });
afterEach(cleanup);

const variants = [
  { id: 101, option_name: "Size", option_value: "42", in_stock: true }, { id: 102, option_name: "Size", option_value: "43", in_stock: false },
  { id: 103, option_name: "Colour", option_value: "Black", in_stock: true },
] as never;

test("product page: choose options, add to cart, merge, cap, buy now", async () => {
  render(<ProductPurchase productId={B} inStock variants={variants} />);
  fireEvent.click(screen.getByText("Add to Cart"));
  assert.match(screen.getByRole("status").textContent ?? "", /Please choose Size and Colour first/);
  assert.equal(storedCart().length, 0);

  assert.ok((screen.getByText("43") as HTMLButtonElement).disabled, "out-of-stock option is disabled");
  fireEvent.click(screen.getByText("42"));
  fireEvent.click(screen.getByText("Black"));
  fireEvent.click(screen.getByText("Add to Cart"));
  assert.match(screen.getByRole("status").textContent ?? "", /Added to your cart/);
  assert.deepEqual(storedCart(), [{ productId: B, variantIds: [101, 103], quantity: 1 }]);

  fireEvent.click(screen.getByText("Add to Cart"));
  assert.equal(storedCart()[0].quantity, 2, "same product and options merge");

  for (let i = 0; i < 8; i++) fireEvent.click(screen.getByLabelText("Increase quantity of this product"));
  fireEvent.click(screen.getByText("Add to Cart"));
  assert.equal(storedCart()[0].quantity, 10, "quantity is capped at 10");
  assert.match(screen.getByRole("status").textContent ?? "", /most you can order/);

  fireEvent.click(screen.getByText("Buy Now"));
  assert.deepEqual(pushed, ["/checkout"]);
});

test("product page: out of stock disables both buttons", () => {
  render(<ProductPurchase productId={C} inStock={false} variants={[]} />);
  assert.ok((screen.getByText("Add to Cart") as HTMLButtonElement).disabled);
  assert.ok((screen.getByText("Buy Now") as HTMLButtonElement).disabled);
  assert.equal(storedCart().length, 0);
});

test("cart: shows current prices, blocks checkout until problems are removed, updates totals", async () => {
  seedCart([{ productId: A, variantIds: [], quantity: 2 }, { productId: B, variantIds: [101, 103], quantity: 1 }, { productId: C, variantIds: [], quantity: 1 }]);
  render(<CartView />);
  await screen.findByText("Plain Tee");
  assert.ok(screen.getByText("This item is out of stock."));
  assert.equal(screen.getByText("Proceed to checkout").getAttribute("aria-disabled"), "true");
  assert.ok(screen.getByText("Colour: Black, Size: 42"));

  fireEvent.click(screen.getByLabelText("Remove Sold Out Cap"));
  await waitFor(() => assert.equal(screen.getByText("Proceed to checkout").getAttribute("href"), "/checkout"));
  assert.ok(screen.getByText("৳2,397"), "subtotal 549×2 + 1299");

  fireEvent.click(screen.getByLabelText("Increase quantity of Plain Tee"));
  await waitFor(() => assert.ok(screen.getByText("৳2,946")));
  assert.equal(storedCart().find((l) => l.productId === A)?.quantity, 3);

  fireEvent.click(screen.getByLabelText("Remove Plain Tee"));
  fireEvent.click(screen.getByLabelText("Remove Sneaker"));
  await screen.findByText("Your cart is empty");
});

test("cart: empty cart shows the empty state, not a spinner", async () => {
  render(<CartView />);
  await screen.findByText("Your cart is empty");
});

const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("checkout: validates, previews delivery, places the order once and clears the cart", async () => {
  seedCart([{ productId: A, variantIds: [], quantity: 2 }, { productId: B, variantIds: [101, 103], quantity: 1 }]);
  render(<CheckoutForm />);
  await screen.findByText("Plain Tee");
  await waitFor(() => assert.ok(screen.getByText("৳2,397")));

  fireEvent.click(screen.getByText(/^Place order/));
  await screen.findAllByText(/Enter your full name|Enter an 11-digit/);
  assert.equal(orderCalls().length, 0, "nothing is sent while the form is invalid");
  assert.equal(document.activeElement?.id, "co-name", "focus moves to the first invalid field");

  fill(/Full name/, "Rahim Uddin"); fill(/Mobile number/, "০১৭১২৩৪৫৬৭৮");
  fill(/^District/, "Dhaka"); fill(/Thana/, "Mirpur"); fill(/Full address/, "House 4, Road 2");
  await waitFor(() => assert.ok(screen.getByText("৳60")));
  assert.ok(screen.getByText("৳2,457"), "total includes inside-Dhaka delivery");
  fill(/^District/, "Sylhet");
  await waitFor(() => assert.ok(screen.getByText("৳120")));
  fill(/^District/, "Dhaka");

  fireEvent.click(screen.getByText(/^Place order/));
  await waitFor(() => assert.equal(orderCalls().length, 1));
  const sent = orderCalls()[0].body;
  assert.match(sent.idempotencyKey, /^[A-Za-z0-9_-]{16,64}$/);
  assert.equal(sent.expectedTotal, 2457);
  assert.equal(sent.website, "");
  assert.deepEqual(sent.items, [{ productId: A, variantIds: [], quantity: 2 }, { productId: B, variantIds: [101, 103], quantity: 1 }]);
  assert.equal(sent.customer.district, "Dhaka");
  assert.ok(!JSON.stringify(sent).includes("price"), "the browser sends no prices except the total the customer saw");

  await waitFor(() => assert.deepEqual(pushed, ["/order/success"]));
  assert.equal(storedCart().length, 0, "cart is cleared after the order");
  const last = JSON.parse(sessionStorage.getItem("msb-last-order") ?? "{}");
  assert.equal(last.orderNo, "MSB-1001");
  assert.equal(last.phone, "01712345678");
});

test("checkout: a rejected order shows the reason, refreshes the cart and uses a new key next time", async () => {
  seedCart([{ productId: A, variantIds: [], quantity: 1 }]);
  render(<CheckoutForm />);
  await screen.findByText("Plain Tee");
  fill(/Full name/, "Rahim Uddin"); fill(/Mobile number/, "01712345678"); fill(/^District/, "Dhaka"); fill(/Thana/, "Mirpur"); fill(/Full address/, "House 4, Road 2");

  orderReply = () => ({ status: 409, body: { ok: false, error: { code: "price_changed", message: "Prices have changed. Please check the new total and place your order again." }, newTotal: 700 } });
  const validateBefore = calls.filter((c) => c.url === "/api/cart/validate").length;
  fireEvent.click(screen.getByText(/^Place order/));
  await screen.findByText(/Prices have changed/);
  await waitFor(() => assert.ok(calls.filter((c) => c.url === "/api/cart/validate").length > validateBefore, "prices are re-checked"));
  assert.equal(storedCart().length, 1, "cart is kept");
  assert.equal(pushed.length, 0);

  orderReply = () => ({ status: 500, body: { ok: false, error: { code: "server_error", message: "We could not place your order. Please try again in a moment." } } });
  fireEvent.click(screen.getByText(/^Place order/));
  await waitFor(() => assert.equal(orderCalls().length, 2));
  await screen.findByText(/could not place your order/);
  fireEvent.click(screen.getByText(/^Place order/));
  await waitFor(() => assert.equal(orderCalls().length, 3));
  const [first, second, third] = orderCalls().map((c) => c.body.idempotencyKey);
  assert.notEqual(first, second, "after a definite rejection the next attempt gets a new key");
  assert.equal(second, third, "after a server error the same key is kept, so a lost success cannot double-order");
  orderReply = () => ({ status: 201, body: { ok: true, orderNo: "MSB-1001", subtotal: 549, shippingFee: 60, total: 609, duplicate: false } });
});

test("checkout: empty cart shows the empty state", async () => {
  render(<CheckoutForm />);
  await screen.findByText("Your cart is empty");
});

test("checkout: unavailable item blocks the order", async () => {
  seedCart([{ productId: C, variantIds: [], quantity: 1 }]);
  render(<CheckoutForm />);
  await screen.findByText("This item is out of stock.");
  fill(/Full name/, "Rahim Uddin"); fill(/Mobile number/, "01712345678"); fill(/^District/, "Dhaka"); fill(/Thana/, "Mirpur"); fill(/Full address/, "House 4, Road 2");
  fireEvent.click(screen.getByText(/^Place order/));
  await screen.findByText(/cannot be ordered/);
  assert.equal(orderCalls().length, 0);
});

test("order confirmation shows the order from this tab, or a safe fallback", async () => {
  sessionStorage.setItem("msb-last-order", JSON.stringify({ orderNo: "MSB-1001", total: 2457, phone: "01712345678", district: "Dhaka", itemCount: 3 }));
  const { unmount } = render(<OrderSuccess />);
  await screen.findByText("MSB-1001");
  assert.ok(screen.getByText("৳2,457"));
  assert.equal(screen.getByText("Track this order").getAttribute("href"), "/track?order=MSB-1001");
  unmount();
  sessionStorage.clear();
  render(<OrderSuccess />);
  await screen.findByText("Track an order");
});

test("tracking: shows the timeline, or one generic message", async () => {
  trackReply = () => ({ status: 200, body: { ok: true, order: { orderNo: "MSB-1001", status: "shipped", placedAt: "2026-11-07T10:00:00Z", paymentMethod: "cod", paymentStatus: "unpaid", subtotal: 549, shippingFee: 60, total: 609, trackingCode: "PTH123", recipientFirstName: "Rahim", district: "Dhaka", area: "Mirpur", items: [{ name: "Plain Tee", variantLabel: null, quantity: 1, unitPrice: 549, thumbnailUrl: null }], events: [{ status: "pending", at: "2026-11-07T10:00:00Z", note: "Order placed" }, { status: "shipped", at: "2026-11-08T10:00:00Z", note: null }] } } });
  render(<TrackOrder initialOrderNo="MSB-1001" />);
  fill(/Mobile number/, "01712345678");
  fireEvent.click(screen.getByText("Track order"));
  await screen.findByText("Courier tracking code:");
  const steps = within(screen.getByLabelText("Order progress")).getAllByRole("listitem");
  assert.equal(steps.length, 5);
  assert.equal(steps.filter((s) => s.getAttribute("aria-current") === "step").length, 1);
  assert.ok(screen.getByText("Pay on delivery", { exact: false }));
  assert.deepEqual(calls.find((c) => c.url === "/api/track")?.body, { orderNo: "MSB-1001", phone: "01712345678" });
  cleanup();

  trackReply = () => ({ status: 404, body: { ok: false, error: { code: "not_found", message: "We could not find an order with those details." } } });
  render(<TrackOrder />);
  fill(/Order number/, "MSB-9"); fill(/Mobile number/, "01712345678");
  fireEvent.click(screen.getByText("Track order"));
  await screen.findByText(/could not find an order/);
});
