import { formatPrice } from "./format";
import { RISK_LABEL } from "./risk";
import type { OrderNotice } from "./order-service";

export interface AlertItem {
  name: string;
  variantLabel: string | null;
  quantity: number;
  unitPrice: number;
}

/** Plain-text message for the admin's Telegram chat. Until the Phase 4 admin panel exists, this is how the owner learns about an order. */
export function buildOrderAlert(notice: OrderNotice, items: AlertItem[], adminUrl?: string): string {
  const c = notice.customer;
  const lines = [
    `🛒 New order ${notice.orderNo}`,
    `Total: ${formatPrice(notice.total)} (cash on delivery)`,
    "",
    c.name,
    c.phone,
    `${c.area}, ${c.district}`,
    c.address,
    "",
    "Items:",
    ...items.map((i) => `${i.quantity} × ${i.name}${i.variantLabel ? ` — ${i.variantLabel}` : ""} (${formatPrice(i.unitPrice)})`),
  ];
  if (notice.riskFlags && notice.riskFlags.length > 0) {
    lines.splice(2, 0, "CHECK BEFORE CONFIRMING:", ...notice.riskFlags.map((f) => `- ${RISK_LABEL[f] ?? f}`));
  }
  if (c.notes) lines.push("", `Note: ${c.notes}`);
  if (adminUrl) lines.push("", `Open in admin: ${adminUrl}`);
  return lines.join("\n").slice(0, 3500);
}
