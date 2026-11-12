"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { adminFetch, useAdminResource } from "@/lib/admin-client";
import { PRODUCT_FILTERS, type AdminProduct, type ProductFilterKey } from "@/lib/admin-products";
import { formatAgo, formatPrice } from "@/lib/format";
import { ImageIcon } from "./icons";

interface ListReply {
  items: AdminProduct[];
  total: number;
  page: number;
  pageSize: number;
}

/** Rating shown on the product card. Both numbers are needed; leave both empty to hide the rating. Enter the figures from your real customer reviews. */
function RatingEditor({ product, busy, onSave }: { product: AdminProduct; busy: boolean; onSave: (avg: number | null, count: number | null) => Promise<boolean> }) {
  const [avg, setAvg] = useState(product.ratingAvg === null ? "" : String(product.ratingAvg));
  const [count, setCount] = useState(product.ratingCount === null ? "" : String(product.ratingCount));
  const [problem, setProblem] = useState<string | null>(null);
  const input = "h-10 w-24 rounded-control border border-line bg-white px-2 text-sm focus:border-brand-600 focus:outline-none";
  function save() {
    if (avg.trim() === "" && count.trim() === "") return void onSave(null, null);
    const a = Number(avg);
    const c = Number(count);
    if (avg.trim() === "" || count.trim() === "" || !(a >= 0 && a <= 5) || !Number.isInteger(c) || c < 0) return setProblem("Enter a rating from 0 to 5 and a whole number of ratings, or clear both.");
    setProblem(null);
    void onSave(a, c);
  }
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer font-semibold text-brand-700">Rating</summary>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted">Average (0-5)<input inputMode="decimal" value={avg} onChange={(e) => setAvg(e.target.value)} className={`${input} mt-1 block`} /></label>
        <label className="text-xs text-muted">Number of ratings<input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} className={`${input} mt-1 block`} /></label>
        <button type="button" disabled={busy} onClick={save} className="btn btn-primary min-h-10 px-4 text-sm disabled:opacity-60">Save</button>
      </div>
      {problem && <p role="alert" className="mt-1 text-xs text-danger">{problem}</p>}
    </details>
  );
}

export default function AdminProducts({ initialFilter }: { initialFilter: ProductFilterKey }) {
  const [filter, setFilter] = useState<ProductFilterKey>(initialFilter);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [changed, setChanged] = useState<Record<string, AdminProduct>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const params = new URLSearchParams({ filter, page: String(page) });
  if (q) params.set("q", q);
  const { state, reload } = useAdminResource<ListReply>(`/api/admin/products?${params}`);
  const data = state.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  async function update(product: AdminProduct, body: { isVisible?: boolean; isFeatured?: boolean; isFlashDeal?: boolean; isBestSeller?: boolean; ratingAvg?: number | null; ratingCount?: number | null }) {
    if (busyId) return false;
    setBusyId(product.id);
    setError(null);
    try {
      const { status, data: reply } = await adminFetch<{ product?: AdminProduct }>(`/api/admin/products/${product.id}`, { method: "PATCH", body });
      if (status === 200 && reply?.ok && reply.product) {
        setChanged((c) => ({ ...c, [product.id]: reply.product as AdminProduct }));
        return true;
      }
      setError(reply?.error?.message ?? "We could not save that. Please try again.");
    } catch {
      setError("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusyId(null);
    }
    return false;
  }

  const clear = () => setChanged({});

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Products</h1>

      <div role="group" aria-label="Filter" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {PRODUCT_FILTERS.map((f) => (
          <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setPage(1); clear(); }} className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${filter === f.key ? "bg-brand-700 text-white" : "border border-line text-ink hover:bg-surface"}`}>
            {f.label}
          </button>
        ))}
      </div>

      <form role="search" onSubmit={(e) => { e.preventDefault(); setQ(typed.trim()); setPage(1); clear(); }} className="flex gap-2">
        <input type="search" aria-label="Search products" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name or product code" className="h-11 min-w-0 flex-1 rounded-control border border-line bg-white px-3 text-base focus:border-brand-600 focus:outline-none" />
        <button type="submit" className="btn btn-primary min-h-11">Search</button>
        {q && <button type="button" onClick={() => { setTyped(""); setQ(""); setPage(1); clear(); }} className="btn btn-outline min-h-11">Clear</button>}
      </form>

      {error && <p role="alert" className="rounded-control bg-red-50 p-3 text-sm text-danger">{error}</p>}
      {state.status === "error" && (
        <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-red-50 p-3 text-sm text-danger">
          <span>{state.message}</span>
          <button type="button" onClick={() => { clear(); reload(); }} className="font-semibold underline">Try again</button>
        </p>
      )}
      {!data && state.status !== "error" && <div className="skeleton h-48 w-full" aria-busy="true" />}
      {data && data.items.length === 0 && <p className="rounded-card border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">No products here.</p>}

      {data && data.items.length > 0 && (
        <ul className={`space-y-3 ${state.status === "loading" ? "opacity-60" : ""}`}>
          {data.items.map((listed) => {
            const p = changed[listed.id] ?? listed;
            const margin = p.sellingPrice !== null && p.costPrice !== null ? p.sellingPrice - p.costPrice : null;
            return (
              <li key={p.id} className="flex gap-3 rounded-card border border-line p-3">
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-control bg-surface">
                  {p.thumbnailUrl ? <Image src={p.thumbnailUrl} alt="" fill sizes="64px" className="object-cover" /> : <div className="flex h-full items-center justify-center text-line"><ImageIcon width={24} height={24} /></div>}
                </div>
                <div className="min-w-0 flex-1">
                  <Link href={`/product/${p.slug}`} className="line-clamp-2 text-sm font-medium text-ink hover:underline" target="_blank">{p.name}</Link>
                  <p className="text-xs text-muted">{p.productCode ? `${p.productCode} · ` : ""}{p.sellingPrice !== null ? formatPrice(p.sellingPrice) : "no price"}{margin !== null ? ` · margin ${formatPrice(margin)}` : ""}</p>
                  <p className="mt-1 flex flex-wrap gap-1.5 text-xs font-semibold">
                    {!p.inStock && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">Out of stock{p.outOfStockSince ? ` ${formatAgo(p.outOfStockSince).replace(" ago", "")}` : ""}</span>}
                    {!p.isVisible && <span className="rounded-full bg-red-50 px-2 py-0.5 text-danger">{p.hiddenReason === "auto_out_of_stock" ? "Hidden automatically" : "Hidden"}</span>}
                    {p.isFeatured && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-brand-800">Featured</span>}
                    {p.isFlashDeal && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">Flash deal</span>}
                    {p.isBestSeller && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-brand-800">Best seller</span>}
                    {p.ratingAvg !== null && p.ratingCount ? <span className="rounded-full bg-surface px-2 py-0.5 text-ink">★ {p.ratingAvg.toFixed(1)} ({p.ratingCount})</span> : null}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" disabled={busyId === p.id} onClick={() => update(p, { isVisible: !p.isVisible })} className="btn btn-outline min-h-10 px-3 text-sm disabled:opacity-60">{p.isVisible ? "Hide" : "Show"}</button>
                    <button type="button" disabled={busyId === p.id} onClick={() => update(p, { isFeatured: !p.isFeatured })} className="btn btn-outline min-h-10 px-3 text-sm disabled:opacity-60">{p.isFeatured ? "Unfeature" : "Feature"}</button>
                    <button type="button" disabled={busyId === p.id} onClick={() => update(p, { isFlashDeal: !p.isFlashDeal })} className="btn btn-outline min-h-10 px-3 text-sm disabled:opacity-60">{p.isFlashDeal ? "Remove flash deal" : "Flash deal"}</button>
                    <button type="button" disabled={busyId === p.id} onClick={() => update(p, { isBestSeller: !p.isBestSeller })} className="btn btn-outline min-h-10 px-3 text-sm disabled:opacity-60">{p.isBestSeller ? "Unpin best seller" : "Pin best seller"}</button>
                  </div>
                  <RatingEditor key={`${p.id}-${p.ratingAvg}-${p.ratingCount}`} product={p} busy={busyId === p.id} onSave={(ratingAvg, ratingCount) => update(p, { ratingAvg, ratingCount })} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {data && pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3">
          <button type="button" disabled={page <= 1} onClick={() => { setPage((n) => n - 1); clear(); }} className="btn btn-outline min-h-11 disabled:opacity-40">Previous</button>
          <span className="text-sm text-muted">Page {page} of {pages} · {data.total} products</span>
          <button type="button" disabled={page >= pages} onClick={() => { setPage((n) => n + 1); clear(); }} className="btn btn-outline min-h-11 disabled:opacity-40">Next</button>
        </nav>
      )}
    </div>
  );
}
