"use client";

import Link from "next/link";
import { useState } from "react";
import { useAdminResource } from "@/lib/admin-client";
import { RANGES, contentPercent, profitPercent, type Bucket, type ContentCounts, type DashboardData, type RangeKey } from "@/lib/admin-stats";
import { formatAgo, formatPrice } from "@/lib/format";
import { ADMIN_STATUS_LABEL } from "@/lib/order-transitions";

const card = "rounded-card border border-line p-4";

function Row({ label, value, strong, hint }: { label: string; value: string; strong?: boolean; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted">{label}{hint && <span className="block text-xs">{hint}</span>}</dt>
      <dd className={strong ? "font-display text-lg font-extrabold text-ink" : "font-semibold text-ink"}>{value}</dd>
    </div>
  );
}

function Money({ title, tone, bucket, note }: { title: string; tone: string; bucket: Bucket; note: string }) {
  const percent = profitPercent(bucket);
  return (
    <section className={card} aria-label={title}>
      <h3 className={`text-sm font-bold ${tone}`}>{title}</h3>
      <p className="text-xs text-muted">{note}</p>
      <dl className="mt-2 divide-y divide-line">
        <Row label="Orders" value={String(bucket.orders)} />
        <Row label="Sales (customers pay)" value={formatPrice(bucket.revenue)} />
        <Row label="Product margin" value={formatPrice(bucket.margin)} />
        <Row label="Delivery fees collected" value={formatPrice(bucket.deliveryFees)} />
        <Row label="Delivery and other costs you entered" value={`− ${formatPrice(bucket.fulfillmentCost)}`} />
        <Row label="Profit" value={`${formatPrice(bucket.profit)}${percent !== null ? ` (${percent}%)` : ""}`} strong />
      </dl>
      {bucket.missingCostOrders > 0 && (
        <p className="mt-2 rounded-control bg-amber-50 p-2 text-xs text-amber-800">{bucket.missingCostOrders} {bucket.missingCostOrders === 1 ? "order has" : "orders have"} an item with no cost price, so its margin counts as zero.</p>
      )}
    </section>
  );
}

/** How many visible products already have the shop's own AI title and English + Bengali description, and how many are still to do. */
function ContentProgress({ counts }: { counts: ContentCounts }) {
  const percent = contentPercent(counts);
  return (
    <section className={card} aria-label="Product text">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-ink">Product text (AI rewrite)</h2>
        <span className="font-display text-lg font-extrabold text-ink">{percent}%</span>
      </div>
      <p className="text-xs text-muted">Own title plus English and Bengali description, counted over visible products.</p>
      <div role="progressbar" aria-label="Products with their own text" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface">
        <div className="h-full rounded-full bg-brand-700" style={{ width: `${percent}%` }} />
      </div>
      <ul className="mt-3 divide-y divide-line text-sm">
        <li className="flex justify-between gap-3 py-2">
          <Link href="/admin/products?filter=text_done" className="text-brand-700 hover:underline">Rewritten</Link>
          <span className="font-semibold">{counts.done} of {counts.total}</span>
        </li>
        <li className="flex justify-between gap-3 py-2">
          <Link href="/admin/products?filter=no_text" className="text-brand-700 hover:underline">Not rewritten yet</Link>
          <span className="font-semibold">{counts.remaining}</span>
        </li>
        {counts.stuck > 0 && (
          <li className="py-2">
            <div className="flex justify-between gap-3">
              <span className="text-danger">Stuck (failed 3 times)</span>
              <span className="font-semibold text-danger">{counts.stuck}</span>
            </div>
            <p className="mt-0.5 text-xs text-muted">Part of “not rewritten yet”. Tried again when the supplier text changes, or when the Product content job is run with retry failed.</p>
          </li>
        )}
      </ul>
    </section>
  );
}

export default function AdminDashboard() {
  const [range, setRange] = useState<RangeKey>("7d");
  const { state, reload } = useAdminResource<{ data: DashboardData }>(`/api/admin/dashboard?range=${range}`);
  const data = state.data?.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Dashboard</h1>
        <div role="group" aria-label="Period" className="flex gap-1.5">
          {RANGES.map((r) => (
            <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)} className={`min-h-10 rounded-full px-3.5 text-sm font-semibold ${range === r.key ? "bg-brand-700 text-white" : "border border-line text-ink hover:bg-surface"}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {state.status === "error" && (
        <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-red-50 p-3 text-sm text-danger">
          <span>{state.message}</span>
          <button type="button" onClick={reload} className="font-semibold underline">Try again</button>
        </p>
      )}
      {!data && state.status !== "error" && <div className="skeleton h-64 w-full" aria-busy="true" />}

      {data && (
        <>
          <section aria-label="To do" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([
              ["pending", "New orders", "/admin/orders?filter=new"],
              ["confirmed", "To send to supplier", "/admin/queue"],
              ["sent_to_supplier", "At supplier", "/admin/orders?filter=supplier"],
              ["shipped", "On the way", "/admin/orders?filter=shipped"],
            ] as const).map(([status, label, href]) => (
              <Link key={status} href={href} className={`${card} block hover:border-ink`}>
                <p className="font-display text-3xl font-extrabold text-ink">{data.stats.openNow[status] ?? 0}</p>
                <p className="text-sm text-muted">{label}</p>
              </Link>
            ))}
          </section>

          {(data.delayed.length > 0 || data.unavailable.length > 0 || data.syncRuns[0]?.status === "failed" || data.syncRuns[0]?.status === "partial") && (
            <section aria-label="Needs attention" className="space-y-3 rounded-card border border-amber-300 bg-amber-50 p-4">
              <h2 className="text-lg font-bold text-amber-900">Needs attention</h2>
              {data.delayed.length > 0 && (
                <div>
                  <h3 className="text-sm font-bold text-amber-900">Waiting too long</h3>
                  <ul className="mt-1 space-y-1 text-sm">
                    {data.delayed.map((d) => (
                      <li key={d.orderNo}>
                        <Link href={`/admin/orders/${d.orderNo}`} className="flex flex-wrap items-center justify-between gap-2 underline-offset-2 hover:underline">
                          <span><span className="font-semibold">{d.orderNo}</span> · {d.customerName} · {formatPrice(d.total)}</span>
                          <span className="text-amber-900">{ADMIN_STATUS_LABEL[d.status]} for {Math.round(d.hours)} h (limit {d.limitHours} h)</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {data.unavailable.length > 0 && (
                <div>
                  <h3 className="text-sm font-bold text-amber-900">Items out of stock in open orders</h3>
                  <ul className="mt-1 space-y-1 text-sm">
                    {data.unavailable.map((u) => (
                      <li key={u.orderNo}>
                        <Link href={`/admin/orders/${u.orderNo}`} className="underline-offset-2 hover:underline">
                          <span className="font-semibold">{u.orderNo}</span> · {u.items.join(", ")}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(data.syncRuns[0]?.status === "failed" || data.syncRuns[0]?.status === "partial") && (
                <p className="text-sm text-amber-900"><span className="font-bold">Supplier sync {data.syncRuns[0].status}.</span> {data.syncRuns[0].error ?? "Existing data was kept."}</p>
              )}
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <Money title="Delivered" tone="text-success" bucket={data.stats.realized} note="Money you have earned. Orders are counted by the day they were placed." />
            <Money title="Still open" tone="text-brand-800" bucket={data.stats.expected} note="What you will earn if these are delivered." />
            <section className={card} aria-label="Cancelled and returned">
              <h3 className="text-sm font-bold text-danger">Cancelled / returned</h3>
              <p className="text-xs text-muted">Not counted in profit.</p>
              <dl className="mt-2 divide-y divide-line">
                <Row label="Orders" value={String(data.stats.lost.orders)} />
                <Row label="Value" value={formatPrice(data.stats.lost.revenue)} />
                <Row label="Orders placed in this period" value={String(data.stats.placed)} />
              </dl>
            </section>
          </div>

          {data.content && data.content.total > 0 && <ContentProgress counts={data.content} />}

          <div className="grid gap-4 lg:grid-cols-2">
            <section className={card} aria-label="Products">
              <h2 className="text-lg font-bold text-ink">Products</h2>
              <ul className="mt-2 divide-y divide-line text-sm">
                <li className="flex justify-between py-2"><Link href="/admin/products?filter=out_of_stock" className="text-brand-700 hover:underline">Visible but out of stock</Link><span className="font-semibold">{data.products.outOfStock}</span></li>
                <li className="flex justify-between py-2"><Link href="/admin/products?filter=auto_hidden" className="text-brand-700 hover:underline">Hidden automatically</Link><span className="font-semibold">{data.products.autoHidden}</span></li>
                <li className="flex justify-between py-2"><Link href="/admin/products?filter=hidden" className="text-brand-700 hover:underline">Hidden by you</Link><span className="font-semibold">{data.products.hidden}</span></li>
              </ul>
            </section>
            <section className={card} aria-label="Supplier sync">
              <h2 className="text-lg font-bold text-ink">Supplier sync</h2>
              {data.syncRuns.length === 0 ? (
                <p className="mt-2 text-sm text-muted">No sync has run yet.</p>
              ) : (
                <ul className="mt-2 divide-y divide-line text-sm">
                  {data.syncRuns.map((run, i) => (
                    <li key={`${run.startedAt}-${i}`} className="flex justify-between gap-3 py-2">
                      <span>{run.kind === "full" ? "Full" : "Quick"} · {formatAgo(run.startedAt)}</span>
                      <span className={run.status === "success" ? "text-success" : run.status === "running" ? "text-muted" : "font-semibold text-danger"}>{run.status}{run.status !== "running" ? ` · ${run.productsChanged} changed` : ""}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
