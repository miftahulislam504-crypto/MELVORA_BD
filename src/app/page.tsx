import type { Metadata } from "next";
import Link from "next/link";
import EmptyState from "@/components/EmptyState";
import { ArrowRightIcon, CashIcon, TruckIcon } from "@/components/icons";
import JsonLd from "@/components/JsonLd";
import ProductGrid from "@/components/ProductGrid";
import SectionHeading from "@/components/SectionHeading";
import { pageWidth } from "@/components/ui";
import { getCategories, getHomeProducts } from "@/lib/catalog";
import { siteConfig } from "@/lib/config";
import { websiteJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const trustPoints = [
  { icon: CashIcon, title: "Cash on delivery", text: "Pay when your order arrives." },
  { icon: TruckIcon, title: "Delivery across Bangladesh", text: "We ship to every district." },
];

export default async function Home() {
  const [categories, { featured, newest, failed }] = await Promise.all([getCategories(), getHomeProducts()]);
  const hasProducts = featured.length + newest.length > 0;

  return (
    <>
      <JsonLd data={websiteJsonLd()} />

      <section className="bg-brand-700 text-white">
        <div className={`${pageWidth} py-12 sm:py-16 lg:py-20`}>
          <h1 className="max-w-2xl text-4xl font-extrabold leading-tight sm:text-5xl">Everyday style, delivered to your door.</h1>
          <p className="mt-4 max-w-xl text-base text-brand-100 sm:text-lg">{siteConfig.tagline}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/shop" className="btn btn-light">
              Shop now <ArrowRightIcon width={18} height={18} />
            </Link>
            {categories.length > 0 && (
              <a href="#categories" className="btn border-white/40 text-white hover:bg-white/10">Browse categories</a>
            )}
          </div>
        </div>
      </section>

      <section aria-label="Why shop with us" className="border-b border-line bg-white">
        <ul className={`${pageWidth} grid gap-4 py-5 sm:grid-cols-2`}>
          {trustPoints.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                <Icon />
              </span>
              <span>
                <span className="block text-sm font-semibold text-ink">{title}</span>
                <span className="block text-sm text-muted">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className={`${pageWidth} space-y-12 py-10`}>
        {categories.length > 0 && (
          <section id="categories" aria-labelledby="cat-heading" className="scroll-mt-24">
            <SectionHeading title="Shop by category" />
            <h2 id="cat-heading" className="sr-only">Categories</h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {categories.map((category) => (
                <li key={category.id}>
                  <Link
                    href={`/category/${category.slug}`}
                    className="flex min-h-20 items-center justify-between gap-3 rounded-card border border-line bg-brand-50 px-4 py-3 transition-colors hover:border-brand-700"
                  >
                    <span>
                      <span className="block font-display text-base font-bold text-ink">{category.name}</span>
                      {category.productCount !== null && <span className="block text-xs text-muted">{category.productCount} products</span>}
                    </span>
                    <ArrowRightIcon className="shrink-0 text-brand-700" width={18} height={18} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {featured.length > 0 && (
          <section aria-label="Featured products">
            <SectionHeading title="Featured" href="/shop" />
            <ProductGrid products={featured} />
          </section>
        )}

        {newest.length > 0 && (
          <section aria-label="New arrivals">
            <SectionHeading title="New arrivals" href="/shop" />
            <ProductGrid products={newest} />
          </section>
        )}

        {!hasProducts &&
          (failed ? (
            <EmptyState title="We could not load products" text="Something went wrong on our side. Please try again in a moment." action={{ href: "/", label: "Try again" }} />
          ) : (
            <EmptyState title="Products are on the way" text="We are getting the catalogue ready. Please check back soon." />
          ))}
      </div>
    </>
  );
}
