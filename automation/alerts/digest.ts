import { formatPrice } from "../../src/lib/format";
import type { DelayedOrder, UnavailableOrder } from "../../src/lib/admin-stats";
import { ADMIN_STATUS_LABEL } from "../../src/lib/order-transitions";

export interface DigestInput {
  delayed: DelayedOrder[];
  unavailable: UnavailableOrder[];
  /** What the out-of-stock rule did in this run. */
  stock: { hidden: number; shown: number; days: number | null };
  adminUrl: string;
}

const MAX_LINES = 12;
const cap = (lines: string[], total: number) => (total > lines.length ? [...lines, `…and ${total - lines.length} more`] : lines);

/** One Telegram message for everything new. Returns null when there is nothing to say. */
export function buildDigest(input: DigestInput): string | null {
  const { delayed, unavailable, stock } = input;
  const sections: string[] = [];

  if (delayed.length > 0) {
    const lines = delayed.slice(0, MAX_LINES).map((d) => `• ${d.orderNo} · ${d.customerName} · ${formatPrice(d.total)} · ${ADMIN_STATUS_LABEL[d.status]} for ${Math.round(d.hours)} h (limit ${d.limitHours} h)`);
    sections.push(["Waiting too long:", ...cap(lines, delayed.length)].join("\n"));
  }
  if (unavailable.length > 0) {
    const lines = unavailable.slice(0, MAX_LINES).map((u) => `• ${u.orderNo} · ${u.items.join(", ")}`);
    sections.push(["Items out of stock in open orders:", ...cap(lines, unavailable.length)].join("\n"));
  }
  if (stock.hidden > 0 || stock.shown > 0) {
    const parts: string[] = [];
    if (stock.hidden > 0) parts.push(`hid ${stock.hidden} ${stock.hidden === 1 ? "product" : "products"} that stayed out of stock${stock.days ? ` for ${stock.days}+ days` : ""}`);
    if (stock.shown > 0) parts.push(`showed ${stock.shown} again, back in stock`);
    sections.push(`Stock rule: ${parts.join("; ")}.`);
  }
  if (sections.length === 0) return null;

  return ["⚠️ MIx Shop BD needs attention", "", sections.join("\n\n"), "", `Open admin: ${input.adminUrl}`].join("\n").slice(0, 3500);
}
