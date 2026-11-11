"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo } from "react";
import { cartSubtotal, type LineStatus, type ResolvedLine } from "@/lib/cart-resolve";
import { cart, useCartLines } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";
import { useResolvedCart } from "@/lib/use-resolved-cart";
import EmptyState from "./EmptyState";
import { ImageIcon, TrashIcon } from "./icons";
import QuantityStepper from "./QuantityStepper";
import { pageWidth } from "./ui";

export const PROBLEM_TEXT: Record<Exclude<LineStatus, "ok">, string> = {
  unavailable: "This item is no longer available.",
  out_of_stock: "This item is out of stock.",
  variant_unavailable: "The option you chose is no longer available.",
  variant_required: "This item has changed. Remove it and add it again.",
};

function LineSkeleton() {
  return (
    <li className="flex gap-3 rounded-card border border-line p-3" aria-hidden="true">
      <div className="skeleton h-20 w-20 shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="skeleton h-4 w-3/4" />
        <div className="skeleton h-4 w-1/3" />
      </div>
    </li>
  );
}

export default function CartView() {
  const lines = useCartLines();
  const { status, byKey, refresh } = useResolvedCart(lines);
  const quantities = useMemo(() => new Map((lines ?? []).map((l) => [l.key, l.quantity])), [lines]);

  if (lines === null) {
    return (
      <div className={`${pageWidth} py-8`} aria-busy="true">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Your cart</h1>
        <ul className="mt-6 space-y-3">
          <LineSkeleton />
          <LineSkeleton />
        </ul>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className={`${pageWidth} py-8`}>
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Your cart</h1>
        <div className="mt-5">
          <EmptyState title="Your cart is empty" text="Add something you like and it will show up here." action={{ href: "/shop", label: "Browse all products" }} />
        </div>
      </div>
    );
  }

  const resolved = lines.map((l) => byKey.get(l.key));
  const settled = resolved.every((r): r is ResolvedLine => r !== undefined);
  const problems = resolved.filter((r): r is ResolvedLine => r !== undefined && r.status !== "ok").length;
  const subtotal = cartSubtotal([...byKey.values()], quantities);
  const canCheckout = settled && problems === 0;

  return (
    <div className={`${pageWidth} py-6 sm:py-8`}>
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Your cart</h1>

      {status === "error" && (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control bg-red-50 p-3 text-sm text-danger">
          <span>We could not check prices and availability. Please try again.</span>
          <button type="button" onClick={refresh} className="font-semibold underline">Try again</button>
        </div>
      )}
      {problems > 0 && (
        <p role="alert" className="mt-4 rounded-control bg-red-50 p-3 text-sm text-danger">
          Some items cannot be ordered. Remove them to continue.
        </p>
      )}

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
        <ul className="space-y-3">
          {lines.map((line) => {
            const r = byKey.get(line.key);
            if (!r) return status === "error" ? null : <LineSkeleton key={line.key} />;
            const ok = r.status === "ok";
            const name = r.name ?? "Unavailable item";
            return (
              <li key={line.key} className="flex gap-3 rounded-card border border-line p-3">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-control bg-surface">
                  {r.image ? (
                    <Image src={r.image} alt="" fill sizes="80px" className={`object-cover ${ok ? "" : "opacity-50"}`} />
                  ) : (
                    <div className="flex h-full items-center justify-center text-line">
                      <ImageIcon width={28} height={28} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    {r.slug ? (
                      <Link href={`/product/${r.slug}`} className="line-clamp-2 text-sm font-medium text-ink hover:underline">{name}</Link>
                    ) : (
                      <p className="text-sm font-medium text-muted">{name}</p>
                    )}
                    <button type="button" onClick={() => cart.remove(line.key)} aria-label={`Remove ${name}`} className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-muted hover:bg-surface hover:text-danger">
                      <TrashIcon />
                    </button>
                  </div>
                  {r.variantLabel && <p className="mt-0.5 text-sm text-muted">{r.variantLabel}</p>}
                  {ok ? (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <QuantityStepper value={line.quantity} onChange={(q) => cart.setQuantity(line.key, q)} label={name} />
                      <div className="text-right">
                        <p className="font-display text-base font-bold text-ink">{formatPrice((r.unitPrice ?? 0) * line.quantity)}</p>
                        {line.quantity > 1 && <p className="text-xs text-muted">{formatPrice(r.unitPrice)} each</p>}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-sm font-medium text-danger">{PROBLEM_TEXT[r.status as Exclude<LineStatus, "ok">]}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <aside aria-label="Order summary" className="rounded-card border border-line bg-surface p-4 lg:sticky lg:top-24">
          <h2 className="text-lg font-bold text-ink">Summary</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="font-semibold text-ink">{settled ? formatPrice(subtotal) : "…"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Delivery</dt>
              <dd className="text-muted">Added at checkout</dd>
            </div>
          </dl>
          {canCheckout ? (
            <Link href="/checkout" className="btn btn-primary mt-4 w-full">Proceed to checkout</Link>
          ) : (
            <span aria-disabled="true" className="btn btn-primary mt-4 w-full cursor-not-allowed opacity-50">Proceed to checkout</span>
          )}
          <Link href="/shop" className="mt-3 block text-center text-sm font-semibold text-brand-700 hover:text-brand-800">Continue shopping</Link>
          <p className="mt-3 text-center text-xs text-muted">Pay cash on delivery.</p>
        </aside>
      </div>
    </div>
  );
}
