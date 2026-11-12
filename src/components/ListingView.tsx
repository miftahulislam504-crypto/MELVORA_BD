import { redirect } from "next/navigation";
import { getCategories, listProducts, type Category } from "@/lib/catalog";
import { activeFilterCount, buildHref, listingParams, PAGE_SIZE, type ListingQuery } from "@/lib/listing";
import Breadcrumbs, { type Crumb } from "./Breadcrumbs";
import EmptyState from "./EmptyState";
import ListingFilters from "./ListingFilters";
import Pagination from "./Pagination";
import ProductGrid from "./ProductGrid";
import { pageWidth } from "./ui";

interface ListingViewProps {
  basePath: string;
  query: ListingQuery;
  title: string;
  intro?: string;
  /** Longer text shown under the product list on page 1 (own wording for search engines). Hidden while searching or filtering. */
  about?: string;
  crumbs: Crumb[];
  /** Set on /category/[slug]. Overrides the category in the URL. */
  fixedCategory?: Category;
}

/** The product list shared by /shop, /category/[slug] and /search. */
export default async function ListingView({ basePath, query, title, intro, about, crumbs, fixedCategory }: ListingViewProps) {
  const categories = await getCategories();
  const category = fixedCategory ?? categories.find((c) => c.slug === query.category) ?? null;
  const isFixed = Boolean(fixedCategory);

  const result = await listProducts({ ...query, categoryId: category?.id ?? null });
  const options = { fixedCategory: isFixed };

  // A page past the end (old bookmark, fewer products than before): go back to page 1.
  if (result.outOfRange) redirect(buildHref(basePath, listingParams(query, options, { page: null })));

  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const filtered = activeFilterCount(query, isFixed) > 0 || query.q !== "";

  return (
    <div className={`${pageWidth} py-6 sm:py-8`}>
      <Breadcrumbs items={crumbs} />
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">{title}</h1>
      {intro && <p className="mt-1 max-w-2xl text-sm text-muted">{intro}</p>}
      {!result.failed && result.total > 0 && (
        <p className="mt-1 text-sm text-muted">{result.total} {result.total === 1 ? "product" : "products"}</p>
      )}

      <div className="mt-5">
        <ListingFilters basePath={basePath} query={query} categories={categories} fixedCategory={isFixed} />

        {result.failed ? (
          <EmptyState title="We could not load products" text="Something went wrong on our side. Please try again in a moment." action={{ href: basePath, label: "Try again" }} />
        ) : result.items.length === 0 ? (
          filtered ? (
            <EmptyState
              title="No products found"
              text="Try a different search, or remove some filters."
              action={
                activeFilterCount(query, isFixed) > 0
                  ? { href: buildHref(basePath, { q: query.q || null }), label: "Clear filters" }
                  : { href: "/shop", label: "Browse all products" }
              }
            />
          ) : (
            <EmptyState title="Products are on the way" text="We are getting the catalogue ready. Please check back soon." />
          )
        ) : (
          <>
            <ProductGrid products={result.items} />
            <Pagination page={query.page} totalPages={totalPages} hrefFor={(page) => buildHref(basePath, listingParams(query, options, { page: page > 1 ? page : null }))} />
          </>
        )}
      </div>

      {about && !filtered && query.page === 1 && (
        <section className="mt-10 max-w-3xl border-t border-line pt-6">
          <h2 className="text-base font-bold text-ink">About {title}</h2>
          <p className="mt-2 text-sm leading-6 text-muted">{about}</p>
        </section>
      )}
    </div>
  );
}
