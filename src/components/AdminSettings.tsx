"use client";

import { useState, type FormEvent } from "react";
import { adminFetch, useAdminResource } from "@/lib/admin-client";
import type { OpsErrors, OpsSettings } from "@/lib/ops-settings";
import { TextField } from "./Field";

type Form = { autoHide: boolean; autoHideDays: string; pending: string; confirmed: string; supplier: string; shipped: string };

const toForm = (s: OpsSettings): Form => ({ autoHide: s.autoHideDays !== null, autoHideDays: String(s.autoHideDays ?? 3), pending: String(s.pendingHours), confirmed: String(s.confirmedHours), supplier: String(s.supplierHours), shipped: String(s.shippedHours) });

function SettingsForm({ initial }: { initial: OpsSettings }) {
  const [form, setForm] = useState<Form>(toForm(initial));
  const [errors, setErrors] = useState<OpsErrors>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (key: keyof Form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const number = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      const body = { autoHideDays: form.autoHide ? number(form.autoHideDays) : null, pendingHours: number(form.pending), confirmedHours: number(form.confirmed), supplierHours: number(form.supplier), shippedHours: number(form.shipped) };
      const { status, data } = await adminFetch<{ applied?: { hidden: number; shown: number } }>("/api/admin/settings", { method: "PUT", body });
      if (status === 200 && data?.ok) {
        const a = data.applied;
        setMessage({ ok: true, text: `Saved.${a ? ` The stock rule hid ${a.hidden} and showed ${a.shown} ${a.hidden + a.shown === 1 ? "product" : "products"}.` : ""}` });
      } else {
        if (data?.fieldErrors) setErrors(data.fieldErrors as OpsErrors);
        setMessage({ ok: false, text: data?.error?.message ?? "We could not save that. Please try again." });
      }
    } catch {
      setMessage({ ok: false, text: "We could not reach the server. Please check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-6">
      <section className="space-y-3 rounded-card border border-line p-4 sm:p-5" aria-labelledby="st-stock">
        <h2 id="st-stock" className="text-lg font-bold text-ink">Out-of-stock products</h2>
        <p className="text-sm text-muted">A product that has been out of stock for this long is hidden from the shop. It is shown again by itself when it is back in stock. Products you hide yourself are never shown again by this rule.</p>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-ink">
          <input type="checkbox" checked={form.autoHide} onChange={(e) => setForm((f) => ({ ...f, autoHide: e.target.checked }))} className="h-5 w-5" />
          Hide products that stay out of stock
        </label>
        {form.autoHide && <TextField id="st-days" label="After how many days (0 = as soon as it is out of stock)" type="number" inputMode="numeric" min={0} max={90} value={form.autoHideDays} onChange={set("autoHideDays")} error={errors.autoHideDays} />}
      </section>

      <section className="space-y-4 rounded-card border border-line p-4 sm:p-5" aria-labelledby="st-delay">
        <h2 id="st-delay" className="text-lg font-bold text-ink">When is an order late?</h2>
        <p className="text-sm text-muted">After this many hours in a step, the order is flagged on the dashboard and you get one Telegram alert.</p>
        <TextField id="st-pending" label="New: not yet confirmed (hours)" type="number" inputMode="numeric" min={1} max={720} value={form.pending} onChange={set("pending")} error={errors.pendingHours} />
        <TextField id="st-confirmed" label="Confirmed: not yet sent to the supplier (hours)" type="number" inputMode="numeric" min={1} max={720} value={form.confirmed} onChange={set("confirmed")} error={errors.confirmedHours} />
        <TextField id="st-supplier" label="At supplier: not yet shipped (hours)" type="number" inputMode="numeric" min={1} max={720} value={form.supplier} onChange={set("supplier")} error={errors.supplierHours} />
        <TextField id="st-shipped" label="Shipped: not yet delivered (hours)" type="number" inputMode="numeric" min={1} max={720} value={form.shipped} onChange={set("shipped")} error={errors.shippedHours} />
      </section>

      {message && <p role={message.ok ? "status" : "alert"} className={`rounded-control p-3 text-sm ${message.ok ? "bg-brand-50 text-brand-800" : "bg-red-50 text-danger"}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full disabled:opacity-60 sm:w-auto">{busy ? "Saving…" : "Save settings"}</button>
    </form>
  );
}

export default function AdminSettings() {
  const { state, reload } = useAdminResource<{ settings: OpsSettings }>("/api/admin/settings");
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Settings</h1>
      {state.status === "error" && (
        <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-red-50 p-3 text-sm text-danger">
          <span>{state.message}</span>
          <button type="button" onClick={reload} className="font-semibold underline">Try again</button>
        </p>
      )}
      {!state.data && state.status !== "error" && <div className="skeleton h-64 w-full" aria-busy="true" />}
      {state.data && <SettingsForm initial={state.data.settings} />}
    </div>
  );
}
