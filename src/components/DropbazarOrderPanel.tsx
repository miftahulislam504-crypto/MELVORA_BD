"use client";

import { useState } from "react";
import { adminFetch } from "@/lib/admin-client";
import type { AdminOrder } from "@/lib/admin-orders";
import { SelectField } from "./Field";

interface Reply {
  ok?: boolean;
  message?: string;
  warning?: string;
  needsThana?: { districtName: string; options: { id: number; name: string }[] };
  error?: { message?: string };
}

const STATUS_TEXT: Record<string, string> = {
  pending: "Not sent yet",
  failed: "DropbazarBD refused it",
  placed: "Placed",
  processing: "Being prepared",
  shipped: "Shipped",
  delivered: "Delivered",
  returned: "Returned",
  cancelled: "Cancelled at DropbazarBD",
  refunded: "Refunded",
};

/**
 * Send a confirmed order to DropbazarBD from the admin screen: check it (nothing is created), send it, or cancel it before it ships.
 * Only shown when the order has products from DropbazarBD. An order that also has another supplier's products is placed by hand.
 */
export default function DropbazarOrderPanel({ order, onSent, onChanged }: { order: AdminOrder; onSent?: (orderNo: string) => void; onChanged?: () => void }) {
  const [busy, setBusy] = useState<null | "check" | "send" | "cancel">(null);
  const [reply, setReply] = useState<Reply | null>(null);
  const [thanaId, setThanaId] = useState("");
  const [done, setDone] = useState(false);

  const rows = order.supplierOrders ?? [];
  const row = rows.find((r) => r.supplier.code === "dropbazar");
  if (!row) return null;
  const others = rows.filter((r) => r.supplier.code !== "dropbazar").map((r) => r.supplier.name);
  const placed = ["placed", "processing"].includes(row.status);
  const canSend = order.status === "confirmed" && ["pending", "failed"].includes(row.status);

  async function run(action: "check" | "send" | "cancel") {
    if (busy) return;
    setBusy(action);
    setReply(null);
    try {
      const { data } = await adminFetch(`/api/admin/orders/${encodeURIComponent(order.orderNo)}/dropbazar`, { method: "POST", body: { action, ...(thanaId ? { thanaId: Number(thanaId) } : {}) } });
      const r = (data ?? {}) as Reply;
      setReply(r.ok === undefined && r.error ? { ok: false, message: r.error.message } : r);
      if (r.ok && action === "send") setDone(true);
      if (r.ok && action === "cancel") onChanged?.();
    } catch {
      setReply({ ok: false, message: "We could not reach the server. Check your connection. If you pressed Send, look at the order before pressing it again." });
    } finally {
      setBusy(null);
    }
  }

  const tone = reply?.ok ? (reply.warning ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900") : "bg-red-50 text-danger";

  return (
    <section className="mt-4 rounded-control border border-line bg-surface p-3" aria-label="DropbazarBD">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-ink">DropbazarBD</p>
        <span className="rounded-control bg-white px-2 py-0.5 text-xs font-semibold text-ink">{STATUS_TEXT[row.status] ?? row.status}{row.supplierOrderRef ? ` · ${row.supplierOrderRef}` : ""}</span>
      </div>
      {row.courier || row.trackingCode ? <p className="mt-1 text-xs text-muted">{[row.courier, row.trackingCode].filter(Boolean).join(" · ")}</p> : null}
      {row.lastError && <p role="alert" className="mt-2 rounded-control bg-red-50 p-2 text-xs text-danger">{row.lastError}</p>}

      {others.length > 0 ? (
        <p className="mt-2 text-sm text-muted">This order also has products from {others.join(", ")}, so it is placed by hand for now. Use the details above.</p>
      ) : done ? (
        <div className="mt-2 space-y-2">
          <p role="status" className={`rounded-control p-2 text-sm ${tone}`}>{reply?.message}{reply?.warning ? ` ${reply.warning}` : ""}</p>
          {onSent && <button type="button" onClick={() => onSent(order.orderNo)} className="btn btn-primary min-h-11 w-full">Done, hide this order</button>}
        </div>
      ) : (
        <div className="mt-2 space-y-2">
          {reply?.needsThana && (
            <SelectField id={`db-thana-${order.orderNo}`} label={`Thana in ${reply.needsThana.districtName}`} value={thanaId} onChange={(e) => setThanaId(e.target.value)}>
              <option value="">Choose the thana…</option>
              {reply.needsThana.options.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </SelectField>
          )}
          {reply && <p role={reply.ok ? "status" : "alert"} className={`rounded-control p-2 text-sm ${tone}`}>{reply.message}{reply.warning ? ` ${reply.warning}` : ""}</p>}
          <div className="flex flex-wrap gap-2">
            {canSend && (
              <>
                <button type="button" disabled={busy !== null} onClick={() => run("check")} className="btn btn-outline min-h-11 flex-1 disabled:opacity-60">{busy === "check" ? "Checking…" : "Check with DropbazarBD"}</button>
                <button type="button" disabled={busy !== null} onClick={() => run("send")} className="btn btn-primary min-h-11 flex-1 disabled:opacity-60">{busy === "send" ? "Sending…" : "Send to DropbazarBD"}</button>
              </>
            )}
            {placed && (
              <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm("Cancel this order at DropbazarBD?")) void run("cancel"); }} className="btn btn-outline min-h-11 flex-1 text-danger disabled:opacity-60">{busy === "cancel" ? "Cancelling…" : "Cancel at DropbazarBD"}</button>
            )}
          </div>
          {canSend && <p className="text-xs text-muted">Sending places the order for real and moves it to “sent to supplier”. Check first if you are unsure. Sending twice never makes two orders.</p>}
        </div>
      )}
    </section>
  );
}
