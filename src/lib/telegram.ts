import "server-only";
import { siteConfig } from "./config";
import { buildOrderAlert, type AlertItem } from "./order-alert";
import type { OrderNotice } from "./order-service";
import { getAdminClient } from "./supabase";

/** Send a new-order alert to the admin chat. Does nothing when Telegram is not set up, and never throws. */
export async function sendOrderAlert(notice: OrderNotice): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;
  try {
    const { data, error } = await getAdminClient().from("order_items").select("name_snapshot, variant_label, quantity, unit_price").eq("order_id", notice.orderId).order("id");
    if (error) console.error("[telegram] could not read order items:", error.message);
    const items: AlertItem[] = ((data ?? []) as { name_snapshot: string; variant_label: string | null; quantity: number; unit_price: number }[]).map((r) => ({
      name: r.name_snapshot,
      variantLabel: r.variant_label,
      quantity: r.quantity,
      unitPrice: Number(r.unit_price),
    }));
    await fetch(`${process.env.TELEGRAM_API_BASE || "https://api.telegram.org"}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: buildOrderAlert(notice, items, `${siteConfig.url}/admin/orders/${notice.orderNo}`) }),
      // The request waits for this, so keep it short: a slow alert must not slow the customer's order.
      signal: AbortSignal.timeout(4000),
    });
  } catch (error) {
    console.error("[telegram] order alert failed:", error instanceof Error ? error.message : error);
  }
}
