import type { Metadata } from "next";
import Link from "next/link";
import EmptyState from "@/components/EmptyState";
import ListingView from "@/components/ListingView";
import { pageWidth } from "@/components/ui";
import { getCategories } from "@/lib/catalog";
import { parseListingQuery, type RawSearchParams } from "@/lib/listing";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<RawSearchParams> };

// Search results are never indexed: they are endless near-duplicate pages.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q } = parseListingQuery(await searchParams);
  return { title: q ? `Search: ${q}` : "Search", robots: { index: false, follow: true } };
}

export default async function SearchPage({ searchParams }: Props) {
  const query = parseListingQuery(await searchParams);

  if (!query.q) {
    const categories = await getCategories();
    return (
      <div className={`${pageWidth} py-8`}>
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Search</h1>
        <div className="mt-5">
          <EmptyState title="What are you looking for?" text="Type a product name or code in the search box above." action={{ href: "/shop", label: "Browse all products" }} />
        </div>
        {categories.length > 0 && (
          <ul className="mt-6 flex flex-wrap gap-2">
            {categories.map((c) => (
              <li key={c.id}>
                <Link href={`/category/${c.slug}`} className="chip">{c.name}</Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return <ListingView basePath="/search" query={query} title={`Results for “${query.q}”`} crumbs={[{ label: "Search" }]} />;
}
