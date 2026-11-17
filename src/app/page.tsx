import type { Metadata } from "next";
import EmptyState from "@/components/EmptyState";
import BenefitsStrip from "@/components/home/BenefitsStrip";
import CategoryShelves from "@/components/home/CategoryShelves";
import CategoryTiles from "@/components/home/CategoryTiles";
import FlashDeals from "@/components/home/FlashDeals";
import HeroSlider from "@/components/home/HeroSlider";
import HomeHeading from "@/components/home/HomeHeading";
import InfiniteProducts from "@/components/home/InfiniteProducts";
import OfferBanner from "@/components/home/OfferBanner";
import ProductRail from "@/components/home/ProductRail";
import WhyChoose from "@/components/home/WhyChoose";
import { FlameIcon, SparklesIcon, StarIcon } from "@/components/icons";
import JsonLd from "@/components/JsonLd";
import { pageWidth } from "@/components/ui";
import { getCategories, getCategoryShelves, getHomeShelves, HOME_MORE_SIZE, HOME_SHELF_SIZE } from "@/lib/catalog";
import { getHomeData } from "@/lib/home";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { alternates: { canonical: "/" } };

/**
 * The home page, top to bottom: slider, shopping benefits, shop by category, trending, special offer, new arrivals,
 * flash deals, best sellers, one block of four products per category, then all products as an endless list that loads more while you scroll,
 * then why choose us (the announcement bar, header and footer come from the layout).
 * Text, slider pictures and the offer come from Admin > Homepage; trending, flash deals, best sellers and ratings come from the products.
 * A section with nothing to show is left out.
 */
export default async function Home() {
  // The category blocks need the category list first; starting them from the (cached) list here keeps them in step with the other reads.
  const [categories, shelves, { content, banners }, categoryShelves] = await Promise.all([getCategories(), getHomeShelves(), getHomeData(), getCategories().then((list) => getCategoryShelves(list))]);
  const { trending, newest, flash, best, more, failed } = shelves;
  const hasProducts = trending.length + newest.length + more.length > 0;

  return (
    <div className="bg-gradient-to-b from-white via-brand-50/30 to-white">
      <JsonLd data={websiteJsonLd()} />
      <JsonLd data={organizationJsonLd()} />

      <HeroSlider banners={banners} />

      <div className={`${pageWidth} space-y-8 py-6 md:space-y-10 md:py-8`}>
        {content.benefits.enabled && <BenefitsStrip items={content.benefits.items} />}

        <CategoryTiles categories={categories} />

        {trending.length > 0 && (
          <section aria-labelledby="trending-heading">
            <HomeHeading id="trending-heading" title="Trending Products" subtitle="Best picks for you" href="/shop" linkLabel="View All" desktopLinkLabel="View all products" icon={<FlameIcon width={22} height={22} className="text-orange-500" />} />
            <ProductRail products={trending} label="trending products" eagerCount={4} />
          </section>
        )}

        {newest.length > 0 && (
          <section aria-labelledby="new-heading">
            <HomeHeading id="new-heading" title="New Arrivals" subtitle="Fresh picks, just added" href="/shop" linkLabel="View All" desktopLinkLabel="View all products" icon={<SparklesIcon width={22} height={22} className="text-brand-600" />} />
            <ProductRail products={newest} label="new arrivals" />
          </section>
        )}

        <OfferBanner offer={content.offer} />

        <FlashDeals flash={content.flash} products={flash} />

        {best.length > 0 && (
          <section aria-labelledby="best-heading">
            <HomeHeading id="best-heading" title="Best Sellers" subtitle="Our most ordered products" href="/shop" linkLabel="View All" desktopLinkLabel="View all products" icon={<StarIcon width={22} height={22} className="text-amber-500" />} />
            <ProductRail products={best} label="best sellers" />
          </section>
        )}

        <CategoryShelves shelves={categoryShelves} />

        {more.length > 0 && (
          <section aria-labelledby="all-heading">
            <HomeHeading id="all-heading" title="All Products" subtitle="Browse everything in the shop" />
            <InfiniteProducts initial={more} startOffset={HOME_SHELF_SIZE + more.length} initialHasMore={more.length === HOME_MORE_SIZE} />
          </section>
        )}

        {content.why.enabled && <WhyChoose title={content.why.title} items={content.why.items} />}

        {!hasProducts &&
          (failed ? (
            <EmptyState title="We could not load products" text="Something went wrong on our side. Please try again in a moment." action={{ href: "/", label: "Try again" }} />
          ) : (
            <EmptyState title="Products are on the way" text="We are getting the catalogue ready. Please check back soon." />
          ))}
      </div>
    </div>
  );
}
