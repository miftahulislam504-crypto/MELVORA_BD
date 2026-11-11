import type { OrderStatus } from "./order-status";

/**
 * The allowed moves of an order. The database function admin_update_order (0005_admin.sql) enforces the same table;
 * a test compares the two. Forward only, plus cancel or return. A wrong tap is fixed in the Supabase table editor.
 */
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["sent_to_supplier", "cancelled"],
  sent_to_supplier: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

export const canTransition = (from: OrderStatus, to: OrderStatus): boolean => TRANSITIONS[from].includes(to);

export const ACTION_LABEL: Record<OrderStatus, string> = {
  pending: "Reopen",
  confirmed: "Confirm order",
  sent_to_supplier: "Mark sent to supplier",
  shipped: "Mark shipped",
  delivered: "Mark delivered",
  cancelled: "Cancel order",
  returned: "Mark returned",
};

/** Moves that end an order. The screen asks "are you sure?" before these. */
export const isEnding = (to: OrderStatus): boolean => to === "cancelled" || to === "returned";

/** Status names as the owner thinks of them (the customer sees friendlier ones on the tracking page). */
export const ADMIN_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "New",
  confirmed: "Confirmed",
  sent_to_supplier: "At supplier",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};
