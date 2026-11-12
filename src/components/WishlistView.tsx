"use client";

import { useEffect, useState } from "react";
import type { ProductSummary } from "@/lib/catalog";
import { useWishlistIds, wishlist } from "@/lib/wishlist-store";
import Breadcrumbs from "./Breadcrumbs";
import EmptyState from "./EmptyState";
import ProductGrid from "./ProductGrid";
import { pageWidth } from "./ui";

type Load = { status: "idle" | "loading" | "error" };

/** The products saved with the heart. The browser keeps only the ids; names, prices and stock are read fresh. */
export default function WishlistView() {
  const ids = useWishlistIds();
  const [loaded, setLoaded] = useState<Record<string, ProductSummary>>({});
  const [load, setLoad] = useState<Load>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (ids === null) return;
    // Only ask when there is something we have not loaded yet (un-hearting a product needs no request).
    if (ids.every((id) => loaded[id])) return;
    let cancelled = false;
    setLoad({ status: "loading" });
    fetch("/api/wishlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as { ok?: boolean; items?: ProductSummary[] } | null;
        if (cancelled) return;
        if (!response.ok || !data?.ok || !Array.isArray(data.items)) return setLoad({ status: "error" });
        const found = new Set(data.items.map((p) => p.id));
        setLoaded((current) => ({ ...current, ...Object.fromEntries((data.items ?? []).map((p) => [p.id, p])) }));
        setLoad({ status: "idle" });
        // A product that is gone (hidden or removed from the shop) is dropped from the list for good.
        ids.filter((id) => !found.has(id)).forEach((id) => wishlist.remove(id));
      })
      .catch(() => !cancelled && setLoad({ status: "error" }));
    return () => {
      cancelled = true;
    };
    // `loaded` is deliberately left out: it changes because of this request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, attempt]);

  const items = (ids ?? []).map((id) => loaded[id]).filter((p): p is ProductSummary => Boolean(p));
  const waiting = ids === null || (ids.length > 0 && items.length === 0 && load.status !== "error");

  return (
    <div className={`${pageWidth} py-6 sm:py-8`}>
      <Breadcrumbs items={[{ label: "Wishlist" }]} />
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Your wishlist</h1>
      <p className="mt-1 text-sm text-muted">Products you saved with the heart. They stay in this browser.</p>
      <div className="mt-5">
        {load.status === "error" && items.length === 0 ? (
          <EmptyState title="We could not load your wishlist" text="Please check your connection and try again." />
        ) : waiting ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4" aria-busy="true">
            {[0, 1, 2, 3].map((n) => <div key={n} className="skeleton aspect-[3/4] w-full" />)}
          </div>
        ) : items.length === 0 ? (
          <EmptyState title="Your wishlist is empty" text="Tap the heart on a product to save it here." action={{ href: "/shop", label: "Browse all products" }} />
        ) : (
          <ProductGrid products={items} />
        )}
        {load.status === "error" && items.length === 0 && (
          <p className="mt-4 text-center"><button type="button" onClick={() => setAttempt((n) => n + 1)} className="btn btn-primary">Try again</button></p>
        )}
      </div>
    </div>
  );
}
