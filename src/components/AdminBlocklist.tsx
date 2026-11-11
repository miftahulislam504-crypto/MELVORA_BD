"use client";

import { useState, type FormEvent } from "react";
import { adminFetch, useAdminResource } from "@/lib/admin-client";
import { BLOCK_KINDS, KIND_LABEL, type BlockedContact, type BlockKind } from "@/lib/blocklist";
import { formatAgo } from "@/lib/format";
import { SelectField, TextField } from "./Field";

const card = "rounded-card border border-line p-4 sm:p-5";

const HINT: Record<BlockKind, string> = {
  phone: "A Bangladesh mobile number, for example 01712345678.",
  name: "Any order whose name contains this text is refused. Use at least 4 letters.",
  address: "Any order whose address contains this text is refused. Use at least 4 letters, and something specific.",
};

function AddForm({ onAdded }: { onAdded: () => void }) {
  const [kind, setKind] = useState<BlockKind>("phone");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const { status, data } = await adminFetch("/api/admin/blocklist", { method: "POST", body: { kind, value, reason } });
      if (status === 200 && data?.ok) {
        setValue("");
        setReason("");
        setMessage({ ok: true, text: "Added. Orders that match are refused from now on." });
        onAdded();
      } else {
        setMessage({ ok: false, text: data?.error?.message ?? "We could not add that. Please try again." });
      }
    } catch {
      setMessage({ ok: false, text: "We could not reach the server. Please check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className={`${card} space-y-4`} aria-label="Add to the blocklist">
      <h2 className="text-lg font-bold text-ink">Block someone</h2>
      <SelectField id="bl-kind" label="Block by" value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>
        {BLOCK_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
      </SelectField>
      <TextField id="bl-value" label={KIND_LABEL[kind]} hint={HINT[kind]} value={value} onChange={(e) => setValue(e.target.value)} inputMode={kind === "phone" ? "tel" : "text"} autoComplete="off" />
      <TextField id="bl-reason" label="Reason" optional hint="For you only. The customer never sees it." value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
      <button type="submit" disabled={busy} className="btn btn-primary w-full sm:w-auto">{busy ? "Adding..." : "Add to blocklist"}</button>
      {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-muted" : "text-danger"}`}>{message.text}</p>}
    </form>
  );
}

function Row({ item, onChanged }: { item: BlockedContact; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(call: () => ReturnType<typeof adminFetch>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { status, data } = await call();
      if (status === 200 && data?.ok) return onChanged();
      setError(data?.error?.message ?? "We could not save that. Please try again.");
    } catch {
      setError("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
      setConfirmRemove(false);
    }
  }

  return (
    <li className={`${card} ${item.active ? "" : "bg-surface"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted">{KIND_LABEL[item.kind]}</p>
          <p className="break-words font-semibold text-ink">{item.value}</p>
          {item.reason && <p className="text-sm text-muted">{item.reason}</p>}
        </div>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${item.active ? "bg-red-50 text-danger" : "bg-white text-muted ring-1 ring-line"}`}>{item.active ? "Blocking" : "Off"}</span>
      </div>
      <p className="mt-2 text-xs text-muted">
        {item.hits === 0 ? "No orders refused yet" : `${item.hits} ${item.hits === 1 ? "order" : "orders"} refused${item.lastHitAt ? `, last ${formatAgo(item.lastHitAt)}` : ""}`}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => run(() => adminFetch(`/api/admin/blocklist/${item.id}`, { method: "PATCH", body: { active: !item.active } }))} className="btn btn-outline min-h-11 px-4 text-sm">
          {item.active ? "Turn off" : "Turn on"}
        </button>
        {confirmRemove ? (
          <>
            <button type="button" disabled={busy} onClick={() => run(() => adminFetch(`/api/admin/blocklist/${item.id}`, { method: "DELETE" }))} className="btn btn-primary min-h-11 px-4 text-sm">Remove for good</button>
            <button type="button" disabled={busy} onClick={() => setConfirmRemove(false)} className="btn btn-outline min-h-11 px-4 text-sm">Keep</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => setConfirmRemove(true)} className="min-h-11 px-2 text-sm font-semibold text-danger hover:underline">Remove</button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </li>
  );
}

export default function AdminBlocklist() {
  const { state, reload } = useAdminResource<{ items: BlockedContact[] }>("/api/admin/blocklist");
  const items = state.data?.items ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-ink">Blocklist</h1>
        <p className="mt-1 text-sm text-muted">Orders from a blocked phone number, or with a blocked name or address, are refused at checkout. The customer is only told that the order could not be accepted online. Orders that look risky but are not blocked show a &ldquo;Check&rdquo; label in Orders.</p>
      </div>

      <AddForm onAdded={reload} />

      {state.status === "error" && (
        <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-red-50 p-3 text-sm text-danger">
          <span>{state.message}</span>
          <button type="button" onClick={reload} className="font-semibold underline">Try again</button>
        </p>
      )}
      {state.status === "loading" && items.length === 0 && <div className="skeleton h-32 w-full" aria-busy="true" />}
      {state.status !== "loading" && state.status !== "error" && items.length === 0 && <p className="text-sm text-muted">Nobody is blocked yet.</p>}
      {items.length > 0 && (
        <ul className="space-y-3" aria-label="Blocked">
          {items.map((item) => <Row key={item.id} item={item} onChanged={reload} />)}
        </ul>
      )}
    </div>
  );
}
