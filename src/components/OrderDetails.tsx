import Image from "next/image";
import { formatDateTime, formatPrice } from "@/lib/format";
import type { TrackedOrder } from "@/lib/order-view";
import { PAYMENT_LABEL, PROGRESS_STEPS, progressIndex, STATUS_LABEL } from "@/lib/order-status";
import { CheckIcon, ImageIcon } from "./icons";

/** One order: where it is, what is in it, what to pay. Used by the tracking page and the account page. */
export default function OrderDetails({ order }: { order: TrackedOrder }) {
  const current = progressIndex(order.status);
  const left = order.status === "cancelled" || order.status === "returned";
  const paid = order.paymentStatus === "paid";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display text-xl font-extrabold text-ink">{order.orderNo}</p>
          {order.placedAt && <p className="text-sm text-muted">Placed {formatDateTime(order.placedAt)}</p>}
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${left ? "bg-red-50 text-danger" : order.status === "delivered" ? "bg-green-50 text-success" : "bg-brand-50 text-brand-800"}`}>
          {STATUS_LABEL[order.status]}
        </span>
      </div>

      {left ? (
        <p className="rounded-control bg-red-50 p-3 text-sm text-danger">This order was {order.status === "cancelled" ? "cancelled" : "returned"}.</p>
      ) : (
        <ol aria-label="Order progress" className="space-y-0">
          {PROGRESS_STEPS.map((step, index) => {
            const done = index <= current;
            return (
              <li key={step} aria-current={index === current ? "step" : undefined} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${done ? "border-brand-700 bg-brand-700 text-white" : "border-line bg-white text-transparent"}`}>
                    <CheckIcon width={14} height={14} strokeWidth={2.6} />
                  </span>
                  {index < PROGRESS_STEPS.length - 1 && <span className={`h-6 w-0.5 ${index < current ? "bg-brand-700" : "bg-line"}`} />}
                </div>
                <p className={`pb-4 text-sm ${index === current ? "font-semibold text-ink" : done ? "text-ink" : "text-muted"}`}>{STATUS_LABEL[step]}</p>
              </li>
            );
          })}
        </ol>
      )}

      {order.trackingCode && (
        <p className="rounded-control bg-surface p-3 text-sm">
          <span className="text-muted">Courier tracking code: </span>
          <span className="font-semibold text-ink">{order.trackingCode}</span>
        </p>
      )}

      <ul className="divide-y divide-line rounded-card border border-line">
        {order.items.map((item, index) => (
          <li key={`${item.name}-${index}`} className="flex gap-3 p-3">
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-control bg-surface">
              {item.thumbnailUrl ? <Image src={item.thumbnailUrl} alt="" fill sizes="56px" className="object-cover" /> : <div className="flex h-full items-center justify-center text-line"><ImageIcon width={22} height={22} /></div>}
            </div>
            <div className="min-w-0 flex-1 text-sm">
              <p className="line-clamp-2 font-medium text-ink">{item.name}</p>
              {item.variantLabel && <p className="text-muted">{item.variantLabel}</p>}
              <p className="text-muted">{item.quantity} × {formatPrice(item.unitPrice)}</p>
            </div>
            <p className="text-sm font-semibold text-ink">{formatPrice(item.unitPrice * item.quantity)}</p>
          </li>
        ))}
      </ul>

      <dl className="space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted">Subtotal</dt>
          <dd className="font-semibold text-ink">{formatPrice(order.subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Delivery</dt>
          <dd className="font-semibold text-ink">{formatPrice(order.shippingFee)}</dd>
        </div>
        <div className="flex justify-between border-t border-line pt-2 text-base">
          <dt className="font-bold text-ink">Total</dt>
          <dd className="font-display font-extrabold text-ink">{formatPrice(order.total)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Payment</dt>
          <dd className="font-semibold text-ink">{PAYMENT_LABEL[order.paymentMethod] ?? order.paymentMethod}{paid ? " · Paid" : order.paymentMethod === "cod" ? " · Pay on delivery" : ""}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Delivery to</dt>
          <dd className="text-right font-semibold text-ink">{[order.recipientFirstName, order.area, order.district].filter(Boolean).join(", ")}</dd>
        </div>
      </dl>

      {order.events.length > 1 && (
        <details className="rounded-card border border-line">
          <summary className="min-h-11 cursor-pointer list-none px-4 py-3 text-sm font-semibold text-ink">History</summary>
          <ul className="space-y-2 border-t border-line px-4 py-3 text-sm">
            {[...order.events].reverse().map((event, index) => (
              <li key={`${event.status}-${index}`} className="flex justify-between gap-3">
                <span className="text-ink">{STATUS_LABEL[event.status]}{event.note && event.note !== "Order placed" ? ` · ${event.note}` : ""}</span>
                <span className="shrink-0 text-muted">{formatDateTime(event.at)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
