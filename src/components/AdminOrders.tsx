"use client";

import Link from "next/link";
import { useState } from "react";
import { useAdminResource } from "@/lib/admin-client";
import { ORDER_FILTERS, type AdminListItem, type OrderFilterKey } from "@/lib/admin-orders";
import { formatAgo, formatPrice } from "@/lib/format";
import { RISK_SHORT } from "@/lib/risk";
import AdminStatusBadge from "./AdminStatusBadge";

interface ListReply {
  items: AdminListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export default function AdminOrders({ initialFilter }: { initialFilter: OrderFilterKey }) {
  const [filter, setFilter] = useState<OrderFilterKey>(initialFilter);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ filter, page: String(page) });
  if (q) params.set("q", q);
  const { state, reload } = useAdminResource<ListReply>(`/api/admin/orders?${params}`);
  const data = state.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Orders</h1>

      <div role="group" aria-label="Filter" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {ORDER_FILTERS.map((f) => (
          <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setPage(1); }} className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${filter === f.key ? "bg-brand-700 text-white" : "border border-line text-ink hover:bg-surface"}`}>
            {f.label}
          </button>
        ))}
      </div>

      <form role="search" onSubmit={(e) => { e.preventDefault(); setQ(typed.trim()); setPage(1); }} className="flex gap-2">
        <input type="search" aria-label="Search orders" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Order number, name or phone" className="h-11 min-w-0 flex-1 rounded-control border border-line bg-white px-3 text-base focus:border-brand-600 focus:outline-none" />
        <button type="submit" className="btn btn-primary min-h-11">Search</button>
        {q && <button type="button" onClick={() => { setTyped(""); setQ(""); setPage(1); }} className="btn btn-outline min-h-11">Clear</button>}
      </form>

      {state.status === "error" && (
        <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-red-50 p-3 text-sm text-danger">
          <span>{state.message}</span>
          <button type="button" onClick={reload} className="font-semibold underline">Try again</button>
        </p>
      )}
      {!data && state.status !== "error" && <div className="skeleton h-48 w-full" aria-busy="true" />}

      {data && data.items.length === 0 && <p className="rounded-card border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">No orders here.</p>}

      {data && data.items.length > 0 && (
        <ul className={`space-y-3 ${state.status === "loading" ? "opacity-60" : ""}`}>
          {data.items.map((o) => (
            <li key={o.orderNo}>
              <Link href={`/admin/orders/${o.orderNo}`} className="block rounded-card border border-line p-4 hover:border-ink">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-base font-extrabold text-ink">{o.orderNo}</span>
                  <AdminStatusBadge status={o.status} />
                </div>
                <p className="mt-1 text-sm text-ink">{o.customerName} · {o.phone}</p>
                <p className="text-sm text-muted">{[o.area, o.district].filter(Boolean).join(", ")} · {o.itemCount} {o.itemCount === 1 ? "item" : "items"}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{formatPrice(o.total)}</span>
                  <span className="text-xs text-muted">{formatAgo(o.createdAt)}</span>
                </div>
                {(o.delayedHours !== null || o.unavailable || o.riskFlags.length > 0) && (
                  <p className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
                    {o.delayedHours !== null && <span className="rounded-full bg-red-50 px-2 py-0.5 text-danger">Waiting {Math.round(o.delayedHours)} h</span>}
                    {o.unavailable && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">Item out of stock</span>}
                    {o.riskFlags.length > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">Check: {o.riskFlags.map((f) => RISK_SHORT[f] ?? f).join(", ")}</span>}
                  </p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {data && pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="btn btn-outline min-h-11 disabled:opacity-40">Previous</button>
          <span className="text-sm text-muted">Page {page} of {pages} · {data.total} orders</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="btn btn-outline min-h-11 disabled:opacity-40">Next</button>
        </nav>
      )}
    </div>
  );
}
