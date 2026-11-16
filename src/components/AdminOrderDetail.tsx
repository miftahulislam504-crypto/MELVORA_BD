"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { adminFetch, useAdminResource } from "@/lib/admin-client";
import type { AdminOrder } from "@/lib/admin-orders";
import { formatDateTime, formatPrice } from "@/lib/format";
import { PAYMENT_LABEL, type OrderStatus } from "@/lib/order-status";
import { RISK_LABEL } from "@/lib/risk";
import { ACTION_LABEL, ADMIN_STATUS_LABEL, isEnding, TRANSITIONS } from "@/lib/order-transitions";
import { buildSupplierSheet } from "@/lib/supplier-order";
import AdminStatusBadge from "./AdminStatusBadge";
import CopyButton from "./CopyButton";
import DropbazarOrderPanel from "./DropbazarOrderPanel";
import { TextAreaField, TextField, SelectField } from "./Field";

const card = "rounded-card border border-line p-4 sm:p-5";
const PAYMENT_OPTIONS = ["unpaid", "pending_verification", "paid", "refunded"];
const PAYMENT_NAME: Record<string, string> = { unpaid: "Unpaid", pending_verification: "Waiting for check", paid: "Paid", refunded: "Refunded" };

type Saved = { order: AdminOrder } | null;

/** Send a change; returns the fresh order or the reason it failed. */
async function patch(orderNo: string, body: Record<string, unknown>): Promise<{ order: AdminOrder } | { error: string; conflict: boolean }> {
  try {
    const { status, data } = await adminFetch<{ order?: AdminOrder }>(`/api/admin/orders/${encodeURIComponent(orderNo)}`, { method: "PATCH", body });
    if (status === 200 && data?.ok && data.order) return { order: data.order };
    return { error: data?.error?.message ?? "We could not save that. Please try again.", conflict: status === 409 };
  } catch {
    return { error: "We could not reach the server. Please check your connection and try again.", conflict: false };
  }
}

/** One tap to block this order's phone number. Asks once first, because it refuses every later order from that number. */
function BlockNumber({ order }: { order: AdminOrder }) {
  const [step, setStep] = useState<"idle" | "confirm" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function block() {
    setStep("busy");
    setError(null);
    try {
      const { status, data } = await adminFetch("/api/admin/blocklist", { method: "POST", body: { kind: "phone", value: order.customer.phone, reason: `Order ${order.orderNo}` } });
      if (status === 200 && data?.ok) return setStep("done");
      setError(data?.error?.message ?? "We could not block that number. Please try again.");
    } catch {
      setError("We could not reach the server. Please check your connection and try again.");
    }
    setStep("confirm");
  }

  if (step === "done") {
    return <p className="mt-3 text-sm text-muted">{order.customer.phone} is blocked. <Link href="/admin/blocklist" className="font-semibold text-brand-700 hover:underline">Open the blocklist</Link></p>;
  }
  if (step === "idle") {
    return <button type="button" onClick={() => setStep("confirm")} className="mt-3 text-sm font-semibold text-danger hover:underline">Block this number</button>;
  }
  return (
    <div className="mt-3 rounded-control border border-line bg-surface p-3 text-sm">
      <p className="text-ink">Orders from {order.customer.phone} will be refused at checkout. You can switch it off later in the blocklist.</p>
      {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={block} disabled={step === "busy"} className="btn btn-primary min-h-11 px-4 text-sm">{step === "busy" ? "Blocking..." : "Block number"}</button>
        <button type="button" onClick={() => setStep("idle")} disabled={step === "busy"} className="btn btn-outline min-h-11 px-4 text-sm">Cancel</button>
      </div>
    </div>
  );
}

function MovePanel({ order, to, onDone, onCancel }: { order: AdminOrder; to: OrderStatus; onDone: (o: AdminOrder) => void; onCancel: () => void }) {
  const [note, setNote] = useState("");
  const [tracking, setTracking] = useState(order.trackingCode ?? "");
  const [ref, setRef] = useState(order.supplierOrderRef ?? "");
  const [cost, setCost] = useState(order.fulfillmentCost === null ? "" : String(order.fulfillmentCost));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const body: Record<string, unknown> = { status: to };
    if (note.trim()) body.eventNote = note.trim();
    if (to === "shipped" && tracking.trim()) body.trackingCode = tracking.trim();
    if (to === "sent_to_supplier") {
      if (ref.trim()) body.supplierOrderRef = ref.trim();
      if (cost.trim()) {
        const n = Number(cost);
        if (!Number.isFinite(n) || n < 0) return setError("Enter the cost as a number, or leave it empty.");
        body.fulfillmentCost = n;
      }
    }
    setBusy(true);
    setError(null);
    const result = await patch(order.orderNo, body);
    setBusy(false);
    if ("order" in result) onDone(result.order);
    else setError(result.error);
  }

  return (
    <form onSubmit={submit} noValidate className="mt-3 space-y-3 rounded-control border border-line bg-surface p-3">
      <p className="text-sm font-bold text-ink">{ACTION_LABEL[to]}{isEnding(to) ? ": are you sure? This cannot be undone." : ""}</p>
      {to === "sent_to_supplier" && (
        <>
          <TextField id="mv-ref" label="Supplier order number" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} optional />
          <TextField id="mv-cost" label="Delivery and other cost you pay the supplier (taka)" type="number" inputMode="decimal" min={0} value={cost} onChange={(e) => setCost(e.target.value)} hint="Used for your profit figures." optional />
        </>
      )}
      {to === "shipped" && <TextField id="mv-track" label="Courier tracking code" value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={80} hint="The customer sees this on the tracking page." optional />}
      <TextField id="mv-note" label="Message to the customer" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} hint="Shown on the customer's tracking page. Do not write anything private here." optional />
      {error && <p role="alert" className="rounded-control bg-red-50 p-2 text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`btn min-h-11 flex-1 disabled:opacity-60 ${isEnding(to) ? "bg-danger text-white" : "btn-primary"}`}>{busy ? "Saving…" : ACTION_LABEL[to]}</button>
        <button type="button" onClick={onCancel} className="btn btn-outline min-h-11">Back</button>
      </div>
    </form>
  );
}

function DetailsForm({ order, onSaved }: { order: AdminOrder; onSaved: (o: AdminOrder) => void }) {
  const [tracking, setTracking] = useState(order.trackingCode ?? "");
  const [ref, setRef] = useState(order.supplierOrderRef ?? "");
  const [payment, setPayment] = useState(order.paymentStatus);
  const [cost, setCost] = useState(order.fulfillmentCost === null ? "" : String(order.fulfillmentCost));
  const [note, setNote] = useState(order.adminNote ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    let fulfillmentCost: number | null = null;
    if (cost.trim()) {
      fulfillmentCost = Number(cost);
      if (!Number.isFinite(fulfillmentCost) || fulfillmentCost < 0) return setMessage({ ok: false, text: "Enter the cost as a number, or leave it empty." });
    }
    setBusy(true);
    setMessage(null);
    const result = await patch(order.orderNo, { trackingCode: tracking, supplierOrderRef: ref, paymentStatus: payment, fulfillmentCost, adminNote: note });
    setBusy(false);
    if ("order" in result) {
      onSaved(result.order);
      setMessage({ ok: true, text: "Saved." });
    } else setMessage({ ok: false, text: result.error });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField id="dt-track" label="Courier tracking code" value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={80} />
      <TextField id="dt-ref" label="Supplier order number" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} />
      <SelectField id="dt-pay" label="Payment" value={payment} onChange={(e) => setPayment(e.target.value)}>
        {PAYMENT_OPTIONS.map((p) => <option key={p} value={p}>{PAYMENT_NAME[p]}</option>)}
      </SelectField>
      <TextField id="dt-cost" label="Delivery and other cost you pay (taka)" type="number" inputMode="decimal" min={0} value={cost} onChange={(e) => setCost(e.target.value)} hint="Used for your profit figures." optional />
      <TextAreaField id="dt-note" label="Internal note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} hint="Only you see this." optional />
      {message && <p role={message.ok ? "status" : "alert"} className={`rounded-control p-2 text-sm ${message.ok ? "bg-brand-50 text-brand-800" : "bg-red-50 text-danger"}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full disabled:opacity-60 sm:w-auto">{busy ? "Saving…" : "Save details"}</button>
    </form>
  );
}

export default function AdminOrderDetail({ orderNo }: { orderNo: string }) {
  const { state, reload } = useAdminResource<{ order: AdminOrder }>(`/api/admin/orders/${encodeURIComponent(orderNo)}`);
  const [saved, setSaved] = useState<Saved>(null);
  const [move, setMove] = useState<OrderStatus | null>(null);
  const order = saved?.order ?? state.data?.order ?? null;

  const refresh = () => {
    setSaved(null);
    setMove(null);
    reload();
  };

  if (!order) {
    return (
      <div className="space-y-4">
        <Link href="/admin/orders" className="text-sm font-semibold text-brand-700 hover:text-brand-800">← All orders</Link>
        {state.status === "error" ? (
          <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-red-50 p-3 text-sm text-danger">
            <span>{state.message}</span>
            <button type="button" onClick={refresh} className="font-semibold underline">Try again</button>
          </p>
        ) : (
          <div className="skeleton h-64 w-full" aria-busy="true" />
        )}
      </div>
    );
  }

  const sheet = buildSupplierSheet(order);
  const open = order.status === "pending" || order.status === "confirmed";
  const next = TRANSITIONS[order.status];
  const profit = order.margin + order.shippingFee - (order.fulfillmentCost ?? 0);
  const whatsapp = `https://wa.me/88${order.customer.phone}`;

  return (
    <div className="space-y-5">
      <Link href="/admin/orders" className="text-sm font-semibold text-brand-700 hover:text-brand-800">← All orders</Link>

      <section className={card} aria-label="Status">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-ink">{order.orderNo}</h1>
            <p className="text-sm text-muted">Placed {formatDateTime(order.createdAt)}</p>
          </div>
          <AdminStatusBadge status={order.status} />
        </div>
        {next.length > 0 ? (
          <div className="mt-3">
            {move === null ? (
              <div className="flex flex-wrap gap-2">
                {next.map((to) => (
                  <button key={to} type="button" onClick={() => setMove(to)} className={`btn min-h-11 ${isEnding(to) ? "btn-outline" : "btn-primary"}`}>{ACTION_LABEL[to]}</button>
                ))}
              </div>
            ) : (
              <MovePanel key={move} order={order} to={move} onCancel={() => setMove(null)} onDone={(o) => { setSaved({ order: o }); setMove(null); }} />
            )}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted">This order is finished, so its status cannot change.</p>
        )}
      </section>

      {open && sheet.warnings.length > 0 && (
        <section aria-label="Check before ordering" className="rounded-card border border-amber-300 bg-amber-50 p-4">
          <h2 className="text-sm font-bold text-amber-900">Check before ordering from the supplier</h2>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-amber-900">{sheet.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </section>
      )}

      {order.riskFlags.length > 0 && (
        <section aria-label="Warning signs" className="rounded-card border border-amber-300 bg-amber-50 p-4">
          <h2 className="text-sm font-bold text-amber-900">Check before confirming</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">
            {order.riskFlags.map((f) => <li key={f}>{RISK_LABEL[f] ?? f}</li>)}
          </ul>
          <p className="mt-2 text-sm text-amber-900">Call the customer to confirm the order before you send it to the supplier.</p>
        </section>
      )}

      <section className={card} aria-label="Customer">
        <h2 className="text-lg font-bold text-ink">Customer</h2>
        <p className="mt-2 font-semibold text-ink">{order.customer.name}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <a href={`tel:${order.customer.phone}`} className="font-semibold text-brand-700 hover:underline">{order.customer.phone}</a>
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 hover:underline">WhatsApp</a>
          {order.customer.email && <span className="text-muted">{order.customer.email}</span>}
        </p>
        <p className="mt-2 text-sm text-ink">{order.address.addressLine}</p>
        <p className="text-sm text-muted">{[order.address.area, order.address.district, order.address.division].filter(Boolean).join(", ")}</p>
        {order.customerNote && <p className="mt-2 rounded-control bg-surface p-2 text-sm"><span className="font-semibold">Customer’s note: </span>{order.customerNote}</p>}
        <BlockNumber order={order} />
      </section>

      <section className={card} aria-label="Items">
        <h2 className="text-lg font-bold text-ink">Items</h2>
        <ul className="mt-2 divide-y divide-line">
          {order.items.map((item, i) => (
            <li key={`${item.name}-${i}`} className="py-3 text-sm">
              <div className="flex justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{item.name}</p>
                  {item.variantLabel && <p className="text-muted">{item.variantLabel}</p>}
                  <p className="text-muted">{item.quantity} × {formatPrice(item.unitPrice)}{item.unitCost !== null ? ` · cost ${formatPrice(item.unitCost)}` : " · no cost on record"}</p>
                </div>
                <p className="shrink-0 font-semibold text-ink">{formatPrice(item.unitPrice * item.quantity)}</p>
              </div>
            </li>
          ))}
        </ul>
        <dl className="mt-2 space-y-1.5 border-t border-line pt-3 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="font-semibold">{formatPrice(order.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Delivery fee</dt><dd className="font-semibold">{formatPrice(order.shippingFee)}</dd></div>
          <div className="flex justify-between text-base"><dt className="font-bold">Customer pays</dt><dd className="font-display font-extrabold">{formatPrice(order.total)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Payment</dt><dd className="font-semibold">{PAYMENT_LABEL[order.paymentMethod] ?? order.paymentMethod} · {PAYMENT_NAME[order.paymentStatus] ?? order.paymentStatus}</dd></div>
          <div className="flex justify-between border-t border-line pt-2"><dt className="text-muted">Product margin</dt><dd className="font-semibold">{formatPrice(order.margin)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Your cost entered</dt><dd className="font-semibold">{order.fulfillmentCost === null ? "none yet" : `− ${formatPrice(order.fulfillmentCost)}`}</dd></div>
          <div className="flex justify-between"><dt className="font-bold">Profit</dt><dd className="font-display font-extrabold">{formatPrice(profit)}</dd></div>
        </dl>
        {order.marginIncomplete && <p className="mt-2 rounded-control bg-amber-50 p-2 text-xs text-amber-800">An item has no cost on record, so the margin and profit are incomplete.</p>}
      </section>

      {(open || order.status === "sent_to_supplier") && order.supplierOrders?.some((r) => r.supplier.code === "dropbazar") && (
        <section className={card} aria-label="DropbazarBD order">
          <DropbazarOrderPanel order={order} onChanged={refresh} />
        </section>
      )}

      {(open || order.status === "sent_to_supplier") && (
        <section className={card} aria-label="Supplier order sheet">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-ink">Supplier order sheet</h2>
            <CopyButton text={sheet.text} label="Copy all" />
          </div>
          <p className="text-sm text-muted">Type these into the supplier’s order form.</p>
          <dl className="mt-3 divide-y divide-line">
            {sheet.fields.filter((f) => f.value).map((f) => (
              <div key={f.label} className="flex items-start justify-between gap-3 py-2 text-sm">
                <div className="min-w-0"><dt className="text-xs text-muted">{f.label}</dt><dd className="break-words font-medium text-ink">{f.value}</dd></div>
                <CopyButton text={f.value} />
              </div>
            ))}
          </dl>
          <ul className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
            {sheet.items.map((it) => (
              <li key={it.title}><p className="font-medium text-ink">{it.title}</p>{it.detail && <p className="text-xs text-muted">{it.detail}</p>}</li>
            ))}
          </ul>
        </section>
      )}

      <section className={card} aria-label="Details">
        <h2 className="mb-3 text-lg font-bold text-ink">Details</h2>
        <DetailsForm key={order.updatedAt} order={order} onSaved={(o) => setSaved({ order: o })} />
      </section>

      <section className={card} aria-label="History">
        <h2 className="text-lg font-bold text-ink">History</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {[...order.events].reverse().map((e, i) => (
            <li key={`${e.status}-${i}`} className="flex justify-between gap-3">
              <span className="text-ink">{ADMIN_STATUS_LABEL[e.status]}{e.note && e.note !== "Order placed" ? <span className="text-muted"> · “{e.note}” (shown to customer)</span> : ""}</span>
              <span className="shrink-0 text-muted">{formatDateTime(e.at)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
