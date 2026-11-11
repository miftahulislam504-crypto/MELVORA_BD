/** Turns the errors raised by admin_update_order (supabase/migrations/0005_admin.sql) into messages for the admin. */

export type AdminErrorCode = "not_found" | "invalid_status" | "invalid_payment" | "invalid_cost" | "too_long" | "bad_transition" | "invalid_request" | "server_error";

export interface AdminFailure {
  code: AdminErrorCode;
  status: number;
  message: string;
}

export const ADMIN_GENERIC: AdminFailure = { code: "server_error", status: 500, message: "Something went wrong. Please try again in a moment." };

const FIELD_NAME: Record<string, string> = {
  tracking_code: "Tracking code",
  supplier_order_ref: "Supplier order reference",
  event_note: "Message to the customer",
  admin_note: "Internal note",
};

const STATUS_NAME: Record<string, string> = {
  pending: "New",
  confirmed: "Confirmed",
  sent_to_supplier: "Sent to supplier",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

export function parseAdminError(message: string | null | undefined): AdminFailure {
  const match = /ADMIN_ERROR:([a-z_]+)(?::(.*))?/s.exec(message ?? "");
  if (!match) return ADMIN_GENERIC;
  const detail = (match[2] ?? "").trim();
  switch (match[1]) {
    case "not_found":
      return { code: "not_found", status: 404, message: "That order was not found." };
    case "invalid_status":
      return { code: "invalid_status", status: 400, message: "That status is not valid." };
    case "invalid_payment":
      return { code: "invalid_payment", status: 400, message: "That payment status is not valid." };
    case "invalid_cost":
      return { code: "invalid_cost", status: 400, message: "The cost must be between 0 and 1,000,000." };
    case "too_long":
      return { code: "too_long", status: 400, message: `${FIELD_NAME[detail] ?? "That text"} is too long.` };
    case "bad_transition": {
      const [from, to] = detail.split(">");
      return { code: "bad_transition", status: 409, message: `This order cannot go from “${STATUS_NAME[from] ?? from}” to “${STATUS_NAME[to] ?? to}”. Reload: it may have changed.` };
    }
    default:
      return ADMIN_GENERIC;
  }
}
