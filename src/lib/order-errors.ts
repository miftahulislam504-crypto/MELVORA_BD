/** Turns the errors raised by create_order (supabase/migrations/0004_orders.sql) into messages a customer can act on. */

export type OrderErrorCode =
  | "invalid_request"
  | "invalid_customer"
  | "invalid_shipping"
  | "invalid_items"
  | "invalid_quantity"
  | "rate_limited"
  | "product_unavailable"
  | "out_of_stock"
  | "no_price"
  | "variant_unavailable"
  | "variant_required"
  | "price_changed"
  | "order_declined"
  | "server_error";

export interface OrderFailure {
  code: OrderErrorCode;
  status: number;
  message: string;
  /** For price_changed: the total the database calculated. */
  newTotal?: number;
}

const KNOWN: OrderErrorCode[] = [
  "invalid_customer",
  "invalid_shipping",
  "invalid_items",
  "invalid_quantity",
  "rate_limited",
  "product_unavailable",
  "out_of_stock",
  "no_price",
  "variant_unavailable",
  "variant_required",
  "price_changed",
];

/** A blocked customer. The answer says nothing about why, so the list cannot be probed. Returned by create_order as { blocked: true }, not raised. */
export const ORDER_DECLINED: OrderFailure = { code: "order_declined", status: 403, message: "We could not accept this order online. Please contact us to place it." };

export const GENERIC_FAILURE: OrderFailure = { code: "server_error", status: 500, message: "We could not place your order. Please try again in a moment." };

export function parseOrderError(message: string | null | undefined): OrderFailure {
  const match = /ORDER_ERROR:([a-z_]+)(?::(.*))?/s.exec(message ?? "");
  const code = match?.[1] as OrderErrorCode | undefined;
  if (!match || !code || !KNOWN.includes(code)) return GENERIC_FAILURE;
  const detail = (match[2] ?? "").trim();
  const name = detail ? `“${detail}”` : "An item in your cart";

  switch (code) {
    case "rate_limited":
      return { code, status: 429, message: "Too many orders were placed with this phone number in the last hour. Please try again later." };
    case "product_unavailable":
      return { code, status: 409, message: "An item in your cart is no longer available. Please review your cart." };
    case "out_of_stock":
      return { code, status: 409, message: `${name} is out of stock. Please remove it from your cart.` };
    case "no_price":
      return { code, status: 409, message: `${name} cannot be ordered right now. Please remove it from your cart.` };
    case "variant_unavailable":
      return { code, status: 409, message: `The option you chose for ${name} is no longer available. Please remove it and add it again.` };
    case "variant_required":
      return { code, status: 409, message: `${name} has changed. Please remove it from your cart and add it again.` };
    case "price_changed": {
      const newTotal = Number(detail);
      return { code, status: 409, message: "Prices have changed. Please check the new total and place your order again.", ...(Number.isFinite(newTotal) ? { newTotal } : {}) };
    }
    default:
      return { code, status: 400, message: "Some order details are not valid. Please review them and try again." };
  }
}
