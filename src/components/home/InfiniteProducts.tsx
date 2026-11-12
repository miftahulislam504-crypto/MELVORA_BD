"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ProductSummary } from "@/lib/catalog";
import { ArrowRightIcon } from "../icons";
import ProductCard from "../ProductCard";

interface Props {
  /** The first products, read on the server so the page opens with them already in place. */
  initial: ProductSummary[];
  /** Where the next load starts. */
  startOffset: number;
  /** False when the first read already reached the last product. */
  initialHasMore: boolean;
}

type Status = "idle" | "loading" | "error";

/**
 * The home page's "All products" list. It never ends by itself: when the reader gets near the bottom, the next products
 * are fetched and added below. Nothing is repeated, and a failed load shows a Try again button instead of looping.
 */
export default function InfiniteProducts({ initial, startOffset, initialHasMore }: Props) {
  const [items, setItems] = useState(initial);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [status, setStatus] = useState<Status>("idle");
  const offset = useRef(startOffset);
  const busy = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const loadMore = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setStatus("loading");
    try {
      const response = await fetch(`/api/products?offset=${offset.current}`, { headers: { Accept: "application/json" } });
      const data = (await response.json()) as { ok?: boolean; items?: ProductSummary[]; hasMore?: boolean };
      if (!response.ok || !data.ok || !Array.isArray(data.items)) throw new Error("load failed");
      const fresh = data.items;
      offset.current += fresh.length;
      // A product added to the shop while someone scrolls can shift the list by one; skip anything already on the screen.
      setItems((current) => {
        const seen = new Set(current.map((p) => p.id));
        return [...current, ...fresh.filter((p) => !seen.has(p.id))];
      });
      setHasMore(data.hasMore === true && fresh.length > 0);
      setStatus("idle");
    } catch {
      setStatus("error");
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || status !== "idle" || typeof IntersectionObserver === "undefined") return;
    // Start loading while the last row is still about two screens away, so the next products are usually there before the reader arrives.
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void loadMore(), { rootMargin: "0px 0px 300px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, status, loadMore, items.length]);

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-5">
        {items.map((product) => (
          <li key={product.id}>
            <ProductCard product={product} />
          </li>
        ))}
      </ul>

      {hasMore && <div ref={sentinel} aria-hidden="true" className="h-px" />}

      <div aria-live="polite" className="mt-6 flex flex-col items-center gap-3 text-center">
        {status === "loading" && (
          <p className="flex items-center gap-2 text-sm font-medium text-muted">
            <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-700" />
            Loading more products…
          </p>
        )}
        {status === "error" && (
          <>
            <p className="text-sm text-muted">We could not load more products.</p>
            <button type="button" onClick={() => void loadMore()} className="btn btn-primary min-h-12 rounded-full px-8">
              Try again
            </button>
          </>
        )}
        {!hasMore && status === "idle" && (
          <>
            <p className="text-sm text-muted">You have seen all our products.</p>
            <Link href="/shop" className="btn btn-primary min-h-12 rounded-full px-8">
              Browse all products
              <ArrowRightIcon width={18} height={18} />
            </Link>
          </>
        )}
      </div>
    </>
  );
}
