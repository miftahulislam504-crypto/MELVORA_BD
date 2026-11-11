"use client";

import { useEffect, useState, type FormEvent } from "react";
import { LAST_ORDER_KEY, type LastOrder } from "@/lib/last-order";
import type { TrackedOrder } from "@/lib/order-view";
import { TextField } from "./Field";
import OrderDetails from "./OrderDetails";
import { pageWidth } from "./ui";

/** Look up an order with its number and the phone number used for it. */
export default function TrackOrder({ initialOrderNo = "" }: { initialOrderNo?: string }) {
  const [orderNo, setOrderNo] = useState(initialOrderNo);
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<TrackedOrder | null>(null);

  // Right after ordering in this tab, the phone number is already known.
  useEffect(() => {
    try {
      const last = JSON.parse(sessionStorage.getItem(LAST_ORDER_KEY) ?? "null") as Partial<LastOrder> | null;
      if (last?.phone && (!initialOrderNo || last.orderNo === initialOrderNo)) {
        setPhone((p) => p || last.phone || "");
        setOrderNo((o) => o || last.orderNo || "");
      }
    } catch {
      // Nothing to prefill.
    }
  }, [initialOrderNo]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    setOrder(null);
    try {
      const response = await fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderNo, phone }) });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; order?: TrackedOrder; error?: { message: string } } | null;
      if (response.ok && data?.ok && data.order) setOrder(data.order);
      else setError(data?.error?.message ?? "We could not look up your order. Please try again.");
    } catch {
      setError("We could not reach the server. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={`${pageWidth} py-6 sm:py-8`}>
      <div className="mx-auto max-w-xl">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Track your order</h1>
        <p className="mt-1 text-sm text-muted">Enter your order number and the phone number you used when you ordered.</p>

        <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4 rounded-card border border-line p-4 sm:p-5">
          <TextField id="tr-order" label="Order number" value={orderNo} onChange={(e) => setOrderNo(e.target.value)} placeholder="MSB-1001" autoCapitalize="characters" autoComplete="off" required />
          <TextField id="tr-phone" label="Mobile number" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" autoComplete="tel" required />
          {error && <p role="alert" className="rounded-control bg-red-50 p-3 text-sm text-danger">{error}</p>}
          <button type="submit" disabled={loading} className="btn btn-primary w-full disabled:cursor-wait disabled:opacity-70">{loading ? "Looking up…" : "Track order"}</button>
        </form>

        {order && (
          <section aria-label="Your order" className="mt-6 rounded-card border border-line p-4 sm:p-5">
            <OrderDetails order={order} />
          </section>
        )}
      </div>
    </div>
  );
}
