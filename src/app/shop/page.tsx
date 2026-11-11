import type { Metadata } from "next";
import ListingView from "@/components/ListingView";
import { parseListingQuery, type RawSearchParams } from "@/lib/listing";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shop all products",
  description: "Browse everyday fashion, lifestyle and home products with cash on delivery across Bangladesh.",
  alternates: { canonical: "/shop" },
};

export default async function ShopPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const query = parseListingQuery(await searchParams);
  return <ListingView basePath="/shop" query={query} title="All products" crumbs={[{ label: "Shop" }]} />;
}
