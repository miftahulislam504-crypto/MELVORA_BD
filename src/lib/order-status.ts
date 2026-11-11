export type OrderStatus = "pending" | "confirmed" | "sent_to_supplier" | "shipped" | "delivered" | "cancelled" | "returned";

const STATUSES: OrderStatus[] = ["pending", "confirmed", "sent_to_supplier", "shipped", "delivered", "cancelled", "returned"];

export const isOrderStatus = (value: unknown): value is OrderStatus => typeof value === "string" && (STATUSES as string[]).includes(value);

/** What the customer sees. "sent_to_supplier" is an internal step and is shown as preparing the order. */
export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Order received",
  confirmed: "Confirmed",
  sent_to_supplier: "Being prepared",
  shipped: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

/** The normal path of an order, in order. */
export const PROGRESS_STEPS: OrderStatus[] = ["pending", "confirmed", "sent_to_supplier", "shipped", "delivered"];

/** Position on the normal path, or -1 for orders that left it (cancelled, returned). */
export const progressIndex = (status: OrderStatus): number => PROGRESS_STEPS.indexOf(status);

export const PAYMENT_LABEL: Record<string, string> = {
  cod: "Cash on delivery",
  bkash: "bKash",
  nagad: "Nagad",
  card: "Card",
};
