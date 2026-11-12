import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Breadcrumbs from "@/components/Breadcrumbs";
import EmptyState from "@/components/EmptyState";
import CountdownTimer from "@/components/home/CountdownTimer";
import { BoltIcon } from "@/components/icons";
import Pagination from "@/components/Pagination";
import ProductGrid from "@/components/ProductGrid";
import { pageWidth } from "@/components/ui";
import { listDeals } from "@/lib/catalog";
import { getHomeData } from "@/lib/home";
import { flashIsLive } from "@/lib/home-content";
import { PAGE_SIZE } from "@/lib/listing";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Deals",
  description: "Discounted products and flash deals from MELVORA BD, with cash on delivery across Bangladesh.",
  alternates: { canonical: "/deals" },
};

export default async function DealsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).page;
  const parsed = Number.parseInt(Array.isArray(raw) ? raw[0] : (raw ?? "1"), 10);
  const page = Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, 500) : 1;
  const [result, { content }] = await Promise.all([listDeals(page), getHomeData()]);
  if (result.outOfRange) redirect("/deals");
  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const live = flashIsLive(content.flash) && content.flash.endsAt;

  return (
    <div className={`${pageWidth} py-6 sm:py-8`}>
      <Breadcrumbs items={[{ label: "Deals" }]} />
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Deals</h1>
      {!result.failed && result.total > 0 && <p className="mt-1 text-sm text-muted">{result.total} {result.total === 1 ? "product" : "products"} on offer, biggest discounts first</p>}

      {live && content.flash.endsAt && (
        <div className="mt-5 flex flex-col gap-3 rounded-card border border-brand-100 bg-gradient-to-r from-brand-50 via-white to-brand-50 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-700 text-amber-400">
              <BoltIcon width={24} height={24} fill="currentColor" strokeWidth={0} />
            </span>
            <div>
              <p className="text-lg font-extrabold leading-tight text-ink">{content.flash.title}</p>
              {content.flash.subtitle && <p className="text-sm text-muted">{content.flash.subtitle}</p>}
            </div>
          </div>
          <CountdownTimer endsAt={content.flash.endsAt} />
        </div>
      )}

      <div className="mt-5">
        {result.failed ? (
          <EmptyState title="We could not load products" text="Something went wrong on our side. Please try again in a moment." action={{ href: "/deals", label: "Try again" }} />
        ) : result.items.length === 0 ? (
          <EmptyState title="No deals right now" text="Check back soon, or browse everything we have." action={{ href: "/shop", label: "Browse all products" }} />
        ) : (
          <>
            <ProductGrid products={result.items} />
            <Pagination page={page} totalPages={totalPages} hrefFor={(n) => (n > 1 ? `/deals?page=${n}` : "/deals")} />
          </>
        )}
      </div>
    </div>
  );
}
