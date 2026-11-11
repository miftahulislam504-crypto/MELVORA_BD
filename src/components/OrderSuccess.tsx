"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { purchaseParams, trackOnce } from "@/lib/analytics";
import { formatPrice } from "@/lib/format";
import { LAST_ORDER_KEY, type LastOrder } from "@/lib/last-order";
import { CheckIcon } from "./icons";
import { pageWidth } from "./ui";

function readLastOrder(): LastOrder | null {
  try {
    const raw = sessionStorage.getItem(LAST_ORDER_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<LastOrder>;
    return typeof data.orderNo === "string" && typeof data.total === "number" ? (data as LastOrder) : null;
  } catch {
    return null;
  }
}

/** Shown right after an order. The details come from this browser tab only, so nobody else's order can be shown here. */
export default function OrderSuccess() {
  const [order, setOrder] = useState<LastOrder | null | undefined>(undefined);
  useEffect(() => {
    const last = readLastOrder();
    setOrder(last);
    if (last) trackOnce(`purchase:${last.orderNo}`, "Purchase", purchaseParams(last));
  }, []);

  return (
    <div className={`${pageWidth} py-10 sm:py-14`}>
      <div className="mx-auto max-w-xl rounded-card border border-line p-6 text-center sm:p-8">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-700">
          <CheckIcon width={28} height={28} />
        </span>
        <h1 className="mt-4 text-2xl font-extrabold text-ink">Thank you, we got your order</h1>

        {order ? (
          <>
            <p className="mt-2 text-sm text-muted">Your order number is</p>
            <p className="font-display text-3xl font-extrabold tracking-tight text-brand-700">{order.orderNo}</p>
            <dl className="mx-auto mt-5 max-w-xs space-y-2 text-left text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Items</dt>
                <dd className="font-semibold text-ink">{order.itemCount}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Delivery to</dt>
                <dd className="font-semibold text-ink">{order.district}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-2">
                <dt className="text-muted">Pay on delivery</dt>
                <dd className="font-display text-base font-extrabold text-ink">{formatPrice(order.total)}</dd>
              </div>
            </dl>
            <p className="mt-5 text-sm text-muted">Save your order number. With your phone number it shows where your order is.</p>
            <Link href={`/track?order=${encodeURIComponent(order.orderNo)}`} className="btn btn-primary mt-5 w-full sm:w-auto">Track this order</Link>
          </>
        ) : order === null ? (
          <>
            <p className="mt-2 text-sm text-muted">Use your order number and phone number to see where your order is.</p>
            <Link href="/track" className="btn btn-primary mt-5 w-full sm:w-auto">Track an order</Link>
          </>
        ) : null}

        <p className="mt-4">
          <Link href="/shop" className="text-sm font-semibold text-brand-700 hover:text-brand-800">Continue shopping</Link>
        </p>
      </div>
    </div>
  );
}
