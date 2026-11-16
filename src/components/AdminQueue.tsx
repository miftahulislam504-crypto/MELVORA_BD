"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { adminFetch, useAdminResource } from "@/lib/admin-client";
import type { AdminOrder } from "@/lib/admin-orders";
import { formatAgo, formatPrice } from "@/lib/format";
import { buildSupplierSheet } from "@/lib/supplier-order";
import CopyButton from "./CopyButton";
import DropbazarOrderPanel from "./DropbazarOrderPanel";
import { TextField } from "./Field";

function QueueCard({ order, onSent }: { order: AdminOrder; onSent: (orderNo: string) => void }) {
  const sheet = buildSupplierSheet(order);
  const [ref, setRef] = useState("");
  const [cost, setCost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function markSent(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const body: Record<string, unknown> = { status: "sent_to_supplier" };
    if (ref.trim()) body.supplierOrderRef = ref.trim();
    if (cost.trim()) {
      const n = Number(cost);
      if (!Number.isFinite(n) || n < 0) return setError("Enter the cost as a number, or leave it empty.");
      body.fulfillmentCost = n;
    }
    setBusy(true);
    setError(null);
    try {
      const { status, data } = await adminFetch(`/api/admin/orders/${order.orderNo}`, { method: "PATCH", body });
      if (status === 200 && data?.ok) onSent(order.orderNo);
      else setError(data?.error?.message ?? "We could not save that. Please try again.");
    } catch {
      setError("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-card border border-line p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={`/admin/orders/${order.orderNo}`} className="font-display text-lg font-extrabold text-ink hover:underline">{order.orderNo}</Link>
        <span className="text-xs text-muted">Confirmed order · placed {formatAgo(order.createdAt)}</span>
      </div>

      {sheet.warnings.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 rounded-control bg-amber-50 p-3 pl-7 text-sm text-amber-900">{sheet.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">Details for the supplier</p>
        <CopyButton text={sheet.text} label="Copy all" />
      </div>
      <dl className="mt-1 divide-y divide-line">
        {sheet.fields.filter((f) => f.value).map((f) => (
          <div key={f.label} className="flex items-start justify-between gap-3 py-2 text-sm">
            <div className="min-w-0"><dt className="text-xs text-muted">{f.label}</dt><dd className="break-words font-medium text-ink">{f.value}</dd></div>
            <CopyButton text={f.value} />
          </div>
        ))}
      </dl>
      <ul className="mt-2 space-y-2 border-t border-line pt-3 text-sm">
        {sheet.items.map((it) => (
          <li key={it.title}>
            <p className="font-medium text-ink">{it.title}</p>
            {sheet.suppliers.length > 1 && it.supplier && <span className="mt-0.5 inline-block rounded-control bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">Order from {it.supplier}</span>}
            {it.detail && <p className="text-xs text-muted">{it.detail}</p>}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink">Cash to collect: <span className="font-semibold">{order.paymentStatus === "paid" ? "already paid" : formatPrice(order.total)}</span></p>

      <DropbazarOrderPanel order={order} onSent={onSent} />

      <form onSubmit={markSent} noValidate className="mt-4 space-y-3 rounded-control border border-line bg-surface p-3">
        <p className="text-sm font-bold text-ink">After you place it with the supplier</p>
        <TextField id={`q-ref-${order.orderNo}`} label="Supplier order number" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} optional />
        <TextField id={`q-cost-${order.orderNo}`} label="Delivery and other cost you pay the supplier (taka)" type="number" inputMode="decimal" min={0} value={cost} onChange={(e) => setCost(e.target.value)} optional />
        {error && <p role="alert" className="rounded-control bg-red-50 p-2 text-sm text-danger">{error}</p>}
        <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full disabled:opacity-60">{busy ? "Saving…" : "Mark sent to supplier"}</button>
      </form>
    </li>
  );
}

export default function AdminQueue() {
  const { state, reload } = useAdminResource<{ orders: AdminOrder[] }>("/api/admin/queue");
  const [sent, setSent] = useState<string[]>([]);
  const orders = (state.data?.orders ?? []).filter((o) => !sent.includes(o.orderNo));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Supplier queue</h1>
        <button type="button" onClick={() => { setSent([]); reload(); }} className="btn btn-outline min-h-10">Refresh</button>
      </div>
      <p className="text-sm text-muted">Confirmed orders that are not placed with the supplier yet, oldest first. Copy the details, place the order on the supplier’s site, then mark it sent here.</p>

      {state.status === "error" && <p role="alert" className="rounded-control bg-red-50 p-3 text-sm text-danger">{state.message}</p>}
      {!state.data && state.status !== "error" && <div className="skeleton h-64 w-full" aria-busy="true" />}
      {state.data && orders.length === 0 && (
        <p className="rounded-card border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">Nothing waiting. Confirm new orders from the <Link href="/admin/orders?filter=new" className="font-semibold text-brand-700">Orders</Link> screen and they will appear here.</p>
      )}
      <ul className="space-y-4">
        {orders.map((o) => <QueueCard key={o.orderNo} order={o} onSent={(no) => setSent((s) => [...s, no])} />)}
      </ul>
    </div>
  );
}
