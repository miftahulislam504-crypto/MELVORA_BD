"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { initiateCheckoutParams, track } from "@/lib/analytics";
import { cartSubtotal } from "@/lib/cart-resolve";
import { cart, useCartLines } from "@/lib/cart-store";
import { validateCheckout, type CheckoutField, type FieldErrors } from "@/lib/checkout";
import { DISTRICTS, findDistrict } from "@/lib/districts";
import { formatPrice } from "@/lib/format";
import { LAST_ORDER_KEY, type LastOrder } from "@/lib/last-order";
import { computeShipping } from "@/lib/shipping";
import { getAccessToken } from "@/lib/supabase-browser";
import { useResolvedCart } from "@/lib/use-resolved-cart";
import { PROBLEM_TEXT } from "./CartView";
import EmptyState from "./EmptyState";
import { SelectField, TextAreaField, TextField } from "./Field";
import { ImageIcon } from "./icons";
import { pageWidth } from "./ui";

interface Values {
  name: string;
  phone: string;
  email: string;
  district: string;
  area: string;
  address: string;
  notes: string;
  /** Honeypot: hidden from people, so only bots fill it in. */
  website: string;
}

const EMPTY: Values = { name: "", phone: "", email: "", district: "", area: "", address: "", notes: "", website: "" };
const FIELD_ORDER: CheckoutField[] = ["name", "phone", "email", "district", "area", "address", "notes"];

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);

export default function CheckoutForm() {
  const router = useRouter();
  const lines = useCartLines();
  const { status, byKey, refresh } = useResolvedCart(lines);

  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const attemptKey = useRef("");
  const checkoutTracked = useRef(false);

  // A signed-in customer gets their saved details filled in. Nothing they already typed is replaced.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getAccessToken();
      if (!token || cancelled) return;
      setSignedIn(true);
      try {
        const response = await fetch("/api/account", { headers: { Authorization: `Bearer ${token}` } });
        const data = (await response.json()) as { ok?: boolean; account?: { profile: Omit<Values, "notes" | "website"> } };
        if (cancelled || !response.ok || !data.ok || !data.account) return;
        const p = data.account.profile;
        setValues((v) => ({ ...v, name: v.name || p.name, phone: v.phone || p.phone, email: v.email || p.email, district: v.district || p.district, area: v.area || p.area, address: v.address || p.address }));
      } catch {
        // Prefill is a convenience only.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // One InitiateCheckout per visit, once the cart is known.
  useEffect(() => {
    if (checkoutTracked.current || !lines || lines.length === 0) return;
    checkoutTracked.current = true;
    track("InitiateCheckout", initiateCheckoutParams(lines));
  }, [lines]);

  const quantities = useMemo(() => new Map((lines ?? []).map((l) => [l.key, l.quantity])), [lines]);

  if (placed) {
    return (
      <div className={`${pageWidth} py-16 text-center`}>
        <p className="text-lg font-semibold text-ink">Order placed. Taking you to your confirmation…</p>
      </div>
    );
  }

  if (lines === null) {
    return (
      <div className={`${pageWidth} py-8`} aria-busy="true">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Checkout</h1>
        <div className="skeleton mt-6 h-64 w-full" />
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className={`${pageWidth} py-8`}>
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Checkout</h1>
        <div className="mt-5">
          <EmptyState title="Your cart is empty" text="Add something to your cart before checking out." action={{ href: "/shop", label: "Browse all products" }} />
        </div>
      </div>
    );
  }

  const resolved = lines.map((l) => byKey.get(l.key));
  const settled = resolved.every((r) => r !== undefined);
  const problems = resolved.filter((r) => r !== undefined && r.status !== "ok");
  const allOk = settled && problems.length === 0;
  const subtotal = cartSubtotal([...byKey.values()], quantities);
  const district = findDistrict(values.district);
  const quote = district ? computeShipping(district.name) : null;
  const total = subtotal + (quote?.fee ?? 0);

  const set = (field: keyof Values) => (event: { target: { value: string } }) => {
    const value = event.target.value;
    setValues((v) => ({ ...v, [field]: value }));
    if (field in errors) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting || lines === null) return;

    const check = validateCheckout(values);
    if (!check.ok) {
      setErrors(check.errors);
      setFormError("Please correct the highlighted fields.");
      const first = FIELD_ORDER.find((f) => check.errors[f]);
      if (first) document.getElementById(`co-${first}`)?.focus();
      return;
    }
    if (!allOk) {
      setFormError(settled ? "Some items in your cart cannot be ordered. Please remove them first." : "We are still checking your cart. Please wait a moment.");
      return;
    }

    setErrors({});
    setFormError(null);
    setSubmitting(true);
    try {
      const token = await getAccessToken();
      attemptKey.current ||= newKey();
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          idempotencyKey: attemptKey.current,
          expectedTotal: total,
          website: values.website,
          customer: { name: values.name, phone: values.phone, email: values.email, district: values.district, area: values.area, address: values.address, notes: values.notes },
          items: lines.map(({ productId, variantIds, quantity }) => ({ productId, variantIds, quantity })),
        }),
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; orderNo?: string; total?: number; error?: { code: string; message: string }; fieldErrors?: FieldErrors } | null;

      if (response.ok && data?.ok && data.orderNo) {
        const last: LastOrder = { orderNo: data.orderNo, total: data.total ?? total, phone: check.value.phone, district: check.value.district, itemCount: lines.reduce((n, l) => n + l.quantity, 0) };
        try {
          sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(last));
        } catch {
          // The confirmation page then shows a shorter message.
        }
        setPlaced(true);
        cart.clear();
        router.push("/order/success");
        return;
      }

      // A rejected order was never created, so the next try gets a fresh key. A server error might have been, so it keeps the key.
      if (response.status === 400 || response.status === 409 || response.status === 422) attemptKey.current = "";
      if (data?.fieldErrors) setErrors(data.fieldErrors);
      setFormError(data?.error?.message ?? "We could not place your order. Please try again in a moment.");
      if (response.status === 409) refresh();
    } catch {
      setFormError("We could not reach the server. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={`${pageWidth} py-6 sm:py-8`}>
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Checkout</h1>
      {!signedIn && (
        <p className="mt-1 text-sm text-muted">
          Ordering as a guest. <Link href="/account/login?next=/checkout" className="font-semibold text-brand-700 hover:text-brand-800">Sign in</Link> to use saved details and see your orders.
        </p>
      )}

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_24rem] lg:items-start">
        <form onSubmit={onSubmit} noValidate className="space-y-6 lg:order-first">
          <section aria-labelledby="co-contact" className="space-y-4 rounded-card border border-line p-4 sm:p-5">
            <h2 id="co-contact" className="text-lg font-bold text-ink">Contact</h2>
            <TextField id="co-name" label="Full name" value={values.name} onChange={set("name")} error={errors.name} autoComplete="name" maxLength={80} required />
            <TextField id="co-phone" label="Mobile number" type="tel" inputMode="tel" value={values.phone} onChange={set("phone")} error={errors.phone} hint="We use this to contact you about your delivery." autoComplete="tel" placeholder="01XXXXXXXXX" required />
            <TextField id="co-email" label="Email" type="email" inputMode="email" value={values.email} onChange={set("email")} error={errors.email} autoComplete="email" optional maxLength={120} />
          </section>

          <section aria-labelledby="co-delivery" className="space-y-4 rounded-card border border-line p-4 sm:p-5">
            <h2 id="co-delivery" className="text-lg font-bold text-ink">Delivery address</h2>
            <SelectField id="co-district" label="District" value={values.district} onChange={set("district")} error={errors.district} required>
              <option value="">Choose your district</option>
              {DISTRICTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </SelectField>
            <TextField id="co-area" label="Thana / Upazila" value={values.area} onChange={set("area")} error={errors.area} autoComplete="address-level2" maxLength={60} required />
            <TextAreaField id="co-address" label="Full address" value={values.address} onChange={set("address")} error={errors.address} hint="House, road, village or area, and a landmark if you can." autoComplete="street-address" maxLength={250} rows={3} required />
            <TextAreaField id="co-notes" label="Note for delivery" value={values.notes} onChange={set("notes")} error={errors.notes} maxLength={300} rows={2} optional />
          </section>

          {/* Honeypot. People never see or reach it. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>
              Website
              <input type="text" name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={set("website")} />
            </label>
          </div>

          <section aria-labelledby="co-payment" className="rounded-card border border-line p-4 sm:p-5">
            <h2 id="co-payment" className="text-lg font-bold text-ink">Payment</h2>
            <p className="mt-2 flex items-start gap-3 rounded-control border border-brand-700 bg-brand-50 p-3 text-sm text-brand-800">
              <span aria-hidden="true" className="mt-1 h-3 w-3 shrink-0 rounded-full border-4 border-brand-700 bg-white" />
              <span>
                <span className="block font-semibold">Cash on delivery</span>
                Pay when your order arrives.
              </span>
            </p>
          </section>

          {formError && (
            <p role="alert" className="rounded-control bg-red-50 p-3 text-sm text-danger">
              {formError}{" "}
              {formError.includes("cart") && <Link href="/cart" className="font-semibold underline">Review cart</Link>}
            </p>
          )}

          <p className="text-xs text-muted">
            By placing your order you agree to our <Link href="/terms" className="underline">Terms of service</Link>, <Link href="/returns" className="underline">Return policy</Link> and <Link href="/privacy" className="underline">Privacy policy</Link>.
          </p>

          <button type="submit" disabled={submitting} className="btn btn-primary w-full disabled:cursor-wait disabled:opacity-70">
            {submitting ? "Placing your order…" : `Place order${district ? ` · ${formatPrice(total)}` : ""}`}
          </button>
        </form>

        <aside aria-label="Order summary" className="rounded-card border border-line bg-surface p-4 sm:p-5 lg:sticky lg:top-24">
          <h2 className="text-lg font-bold text-ink">Order summary</h2>
          {status === "error" && (
            <p role="alert" className="mt-3 rounded-control bg-red-50 p-3 text-sm text-danger">
              We could not check prices and availability. <button type="button" onClick={refresh} className="font-semibold underline">Try again</button>
            </p>
          )}
          <ul className="mt-3 divide-y divide-line">
            {lines.map((line) => {
              const r = byKey.get(line.key);
              if (!r) return status === "error" ? null : <li key={line.key} className="py-3"><div className="skeleton h-12 w-full" /></li>;
              const ok = r.status === "ok";
              return (
                <li key={line.key} className="flex gap-3 py-3">
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-control bg-white">
                    {r.image ? <Image src={r.image} alt="" fill sizes="56px" className="object-cover" /> : <div className="flex h-full items-center justify-center text-line"><ImageIcon width={22} height={22} /></div>}
                  </div>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="line-clamp-2 font-medium text-ink">{r.name ?? "Unavailable item"}</p>
                    {r.variantLabel && <p className="text-muted">{r.variantLabel}</p>}
                    {ok ? <p className="text-muted">Qty {line.quantity}</p> : <p className="font-medium text-danger">{PROBLEM_TEXT[r.status as keyof typeof PROBLEM_TEXT]}</p>}
                  </div>
                  {ok && <p className="text-sm font-semibold text-ink">{formatPrice((r.unitPrice ?? 0) * line.quantity)}</p>}
                </li>
              );
            })}
          </ul>
          <dl className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="font-semibold text-ink">{settled ? formatPrice(subtotal) : "…"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Delivery{quote ? (quote.zone === "inside-dhaka" ? " (inside Dhaka)" : " (outside Dhaka)") : ""}</dt>
              <dd className="font-semibold text-ink">{quote ? formatPrice(quote.fee) : "Choose district"}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-2 text-base">
              <dt className="font-bold text-ink">Total to pay</dt>
              <dd className="font-display font-extrabold text-ink">{settled && quote ? formatPrice(total) : "—"}</dd>
            </div>
          </dl>
          <Link href="/cart" className="mt-4 block text-center text-sm font-semibold text-brand-700 hover:text-brand-800">Edit cart</Link>
        </aside>
      </div>
    </div>
  );
}
