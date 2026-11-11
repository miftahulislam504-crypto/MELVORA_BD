"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { AccountData, AccountProfile } from "@/lib/account-types";
import type { FieldErrors } from "@/lib/checkout";
import { DISTRICTS } from "@/lib/districts";
import { formatDateTime, formatPrice } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/order-status";
import { getAccessToken, getBrowserSupabase } from "@/lib/supabase-browser";
import EmptyState from "./EmptyState";
import { SelectField, TextAreaField, TextField } from "./Field";
import OrderDetails from "./OrderDetails";
import { pageWidth } from "./ui";

type State =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "signed-out" }
  | { kind: "error" }
  | { kind: "ready"; account: AccountData };

type ApiReply = { ok?: boolean; account?: AccountData; error?: { message: string }; fieldErrors?: FieldErrors };

async function callApi(method: "GET" | "PUT" | "POST", path: string, body?: unknown): Promise<{ status: number; data: ApiReply | null }> {
  const token = await getAccessToken();
  if (!token) return { status: 401, data: null };
  const response = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: (await response.json().catch(() => null)) as ApiReply | null };
}

function ProfileForm({ profile, onSaved }: { profile: AccountProfile; onSaved: (account: AccountData) => void }) {
  const [values, setValues] = useState({ name: profile.name, phone: profile.phone, district: profile.district, area: profile.area, address: profile.address });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (field: keyof typeof values) => (event: { target: { value: string } }) => {
    const value = event.target.value;
    setValues((v) => ({ ...v, [field]: value }));
    setMessage(null);
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      const { data } = await callApi("PUT", "/api/account", values);
      if (data?.ok && data.account) {
        onSaved(data.account);
        setMessage({ ok: true, text: "Saved." });
      } else {
        if (data?.fieldErrors) setErrors(data.fieldErrors);
        setMessage({ ok: false, text: data?.error?.message ?? "We could not save your details. Please try again." });
      }
    } catch {
      setMessage({ ok: false, text: "We could not reach the server. Please check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-card border border-line p-4 sm:p-5">
      <TextField id="ac-email" label="Email" value={profile.email} readOnly disabled />
      <TextField id="ac-name" label="Full name" value={values.name} onChange={set("name")} error={errors.name} autoComplete="name" maxLength={80} required />
      <TextField id="ac-phone" label="Mobile number" type="tel" inputMode="tel" value={values.phone} onChange={set("phone")} error={errors.phone} autoComplete="tel" placeholder="01XXXXXXXXX" required />
      <p className="pt-1 text-sm font-semibold text-ink">Saved delivery address <span className="font-normal text-muted">(optional, filled in at checkout)</span></p>
      <SelectField id="ac-district" label="District" value={values.district} onChange={set("district")} error={errors.district}>
        <option value="">Choose your district</option>
        {DISTRICTS.map((d) => (
          <option key={d} value={d}>{d}</option>
        ))}
      </SelectField>
      <TextField id="ac-area" label="Thana / Upazila" value={values.area} onChange={set("area")} error={errors.area} autoComplete="address-level2" maxLength={60} />
      <TextAreaField id="ac-address" label="Full address" value={values.address} onChange={set("address")} error={errors.address} autoComplete="street-address" maxLength={250} rows={3} />
      {message && <p role={message.ok ? "status" : "alert"} className={`rounded-control p-3 text-sm ${message.ok ? "bg-brand-50 text-brand-800" : "bg-red-50 text-danger"}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="btn btn-primary w-full disabled:cursor-wait disabled:opacity-70 sm:w-auto">{busy ? "Saving…" : "Save details"}</button>
    </form>
  );
}

function ClaimForm({ onAdded }: { onAdded: () => void }) {
  const [orderNo, setOrderNo] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const { data } = await callApi("POST", "/api/account/claim", { orderNo, phone });
      if (data?.ok) {
        setMessage({ ok: true, text: "Order added to your account." });
        setOrderNo("");
        setPhone("");
        onAdded();
      } else setMessage({ ok: false, text: data?.error?.message ?? "We could not add that order. Please try again." });
    } catch {
      setMessage({ ok: false, text: "We could not reach the server. Please check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-card border border-line p-4 sm:p-5">
      <TextField id="cl-order" label="Order number" value={orderNo} onChange={(e) => setOrderNo(e.target.value)} placeholder="MSB-1001" autoCapitalize="characters" autoComplete="off" required />
      <TextField id="cl-phone" label="Mobile number used for the order" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" autoComplete="tel" required />
      {message && <p role={message.ok ? "status" : "alert"} className={`rounded-control p-3 text-sm ${message.ok ? "bg-brand-50 text-brand-800" : "bg-red-50 text-danger"}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="btn btn-outline w-full disabled:cursor-wait disabled:opacity-70 sm:w-auto">{busy ? "Adding…" : "Add order"}</button>
    </form>
  );
}

export default function AccountView() {
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      const { status, data } = await callApi("GET", "/api/account");
      if (status === 401) setState({ kind: "signed-out" });
      else if (data?.ok && data.account) setState({ kind: "ready", account: data.account });
      else setState({ kind: "error" });
    } catch {
      setState({ kind: "error" });
    }
  }, []);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setState({ kind: "unavailable" });
      return;
    }
    void load();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setState({ kind: "signed-out" });
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  async function signOut() {
    await getBrowserSupabase()?.auth.signOut();
    setState({ kind: "signed-out" });
  }

  if (state.kind === "loading") {
    return (
      <div className={`${pageWidth} py-8`} aria-busy="true">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">My account</h1>
        <div className="skeleton mt-6 h-40 w-full" />
      </div>
    );
  }

  if (state.kind !== "ready") {
    return (
      <div className={`${pageWidth} py-8 sm:py-12`}>
        <div className="mx-auto max-w-md">
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">My account</h1>
          <div className="mt-5">
            {state.kind === "signed-out" && (
              <EmptyState title="You are not signed in" text="Sign in to see your orders and save your delivery details. You do not need an account to order." action={{ href: "/account/login", label: "Sign in or create an account" }} />
            )}
            {state.kind === "unavailable" && <EmptyState title="Accounts are not available right now" text="You can still order as a guest and track your order with its number." action={{ href: "/track", label: "Track an order" }} />}
            {state.kind === "error" && (
              <div className="rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
                <p className="text-sm text-muted">We could not load your account. Please try again.</p>
                <button type="button" onClick={() => void load()} className="btn btn-primary mt-4">Try again</button>
              </div>
            )}
          </div>
          {state.kind === "signed-out" && (
            <p className="mt-4 text-center text-sm">
              <Link href="/track" className="font-semibold text-brand-700 hover:text-brand-800">Track an order without an account</Link>
            </p>
          )}
        </div>
      </div>
    );
  }

  const { account } = state;
  return (
    <div className={`${pageWidth} py-6 sm:py-8`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">My account</h1>
          <p className="text-sm text-muted">{account.profile.email}</p>
        </div>
        <button type="button" onClick={signOut} className="btn btn-outline min-h-11">Sign out</button>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_24rem] lg:items-start">
        <section aria-labelledby="ac-orders">
          <h2 id="ac-orders" className="mb-3 text-xl font-bold text-ink">My orders</h2>
          {account.orders.length === 0 ? (
            <EmptyState title="No orders yet" text="Orders you place while signed in show up here." action={{ href: "/shop", label: "Browse all products" }} />
          ) : (
            <ul className="space-y-3">
              {account.orders.map((order) => (
                <li key={order.orderNo}>
                  <details className="group rounded-card border border-line">
                    <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                      <span>
                        <span className="block font-display text-base font-bold text-ink">{order.orderNo}</span>
                        <span className="block text-sm text-muted">{formatDateTime(order.placedAt)}</span>
                      </span>
                      <span className="text-right">
                        <span className="block text-sm font-semibold text-ink">{formatPrice(order.total)}</span>
                        <span className="block text-sm text-brand-700">{STATUS_LABEL[order.status]}</span>
                      </span>
                    </summary>
                    <div className="border-t border-line p-4">
                      <OrderDetails order={order} />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-8">
          <section aria-labelledby="ac-details">
            <h2 id="ac-details" className="mb-3 text-xl font-bold text-ink">My details</h2>
            <ProfileForm profile={account.profile} onSaved={(next) => setState({ kind: "ready", account: next })} />
          </section>
          <section aria-labelledby="ac-claim">
            <h2 id="ac-claim" className="mb-1 text-xl font-bold text-ink">Add an earlier order</h2>
            <p className="mb-3 text-sm text-muted">Ordered as a guest before? Add that order to this account.</p>
            <ClaimForm onAdded={() => void load()} />
          </section>
        </div>
      </div>
    </div>
  );
}
