import Link from "next/link";
import type { ProductSummary } from "@/lib/catalog";
import { flashIsLive, type FlashContent } from "@/lib/home-content";
import { ArrowRightIcon, BoltIcon } from "../icons";
import CountdownTimer from "./CountdownTimer";
import ProductRail from "./ProductRail";

/**
 * Flash deals with a countdown. Shown only while an admin has it switched on, an end time in the future is set
 * and at least one product is marked as a flash deal (Admin > Homepage and Admin > Products).
 */
export default function FlashDeals({ flash, products }: { flash: FlashContent; products: ProductSummary[] }) {
  if (!flashIsLive(flash) || products.length === 0 || !flash.endsAt) return null;
  return (
    <section aria-labelledby="flash-heading" className="rounded-card border border-brand-100 bg-gradient-to-r from-brand-50 via-white to-brand-50 p-3 sm:p-4 md:p-6">
      <div className="mb-3 flex flex-col gap-3 md:mb-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-700 text-amber-400">
            <BoltIcon width={24} height={24} fill="currentColor" strokeWidth={0} />
          </span>
          <div>
            <h2 id="flash-heading" className="text-xl font-extrabold leading-tight text-ink md:text-2xl">{flash.title}</h2>
            {flash.subtitle && <p className="text-sm text-muted">{flash.subtitle}</p>}
          </div>
        </div>
        <CountdownTimer endsAt={flash.endsAt} />
      </div>
      <div className="mb-2 flex justify-end">
        <Link href="/deals" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800">
          View all deals
          <ArrowRightIcon width={16} height={16} />
        </Link>
      </div>
      <ProductRail products={products} label="flash deals" />
    </section>
  );
}
