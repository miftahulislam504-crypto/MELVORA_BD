/**
 * Shopping events for Meta Pixel. Everything is optional: with no pixel id set, nothing loads and every call below does nothing.
 * Events carry product ids, counts and money only: never a name, phone number, email or address.
 */

export type ShopEvent = "ViewContent" | "AddToCart" | "InitiateCheckout" | "Purchase";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/** A Meta Pixel id is 8 to 20 digits. Anything else is ignored, because the id is written into a script. */
export function validPixelId(value: string | undefined): string | null {
  return value && /^\d{8,20}$/.test(value.trim()) ? value.trim() : null;
}

/** A Cloudflare Web Analytics token is 32 hex characters. */
export function validCloudflareToken(value: string | undefined): string | null {
  return value && /^[0-9a-f]{32}$/i.test(value.trim()) ? value.trim() : null;
}

const CURRENCY = "BDT";

export const viewContentParams = (product: { id: string; name: string; price: number }) => ({
  content_ids: [product.id],
  content_name: product.name.slice(0, 120),
  content_type: "product",
  value: product.price,
  currency: CURRENCY,
});

export const addToCartParams = (productId: string, price: number | undefined, quantity: number) => ({
  content_ids: [productId],
  content_type: "product",
  num_items: quantity,
  ...(price !== undefined ? { value: price * quantity, currency: CURRENCY } : {}),
});

export const initiateCheckoutParams = (lines: { productId: string; quantity: number }[]) => ({
  content_ids: [...new Set(lines.map((l) => l.productId))],
  content_type: "product",
  num_items: lines.reduce((sum, l) => sum + l.quantity, 0),
});

export const purchaseParams = (order: { total: number; itemCount: number }) => ({
  value: order.total,
  currency: CURRENCY,
  num_items: order.itemCount,
});

/** Sends an event to the pixel if it is loaded. Never throws: tracking must not be able to break the shop. */
export function track(event: ShopEvent, params?: Record<string, unknown>): void {
  try {
    if (typeof window !== "undefined" && typeof window.fbq === "function") window.fbq("track", event, params);
  } catch {
    // ignore
  }
}

/** Like track, but only once per browser tab for the same key (so reloading the thank-you page does not count the order twice). */
export function trackOnce(key: string, event: ShopEvent, params?: Record<string, unknown>): void {
  try {
    const flag = `msb-tracked:${key}`;
    if (sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
  } catch {
    // Storage blocked: better to risk one duplicate than to lose the event.
  }
  track(event, params);
}
