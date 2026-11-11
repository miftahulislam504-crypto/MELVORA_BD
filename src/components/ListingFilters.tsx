import Link from "next/link";
import type { Category } from "@/lib/catalog";
import { activeFilterCount, buildHref, listingParams, SORTS, type ListingQuery } from "@/lib/listing";
import { FilterIcon } from "./icons";

interface ListingFiltersProps {
  basePath: string;
  query: ListingQuery;
  categories: Category[];
  /** True on /category/[slug], where the category cannot be changed. */
  fixedCategory: boolean;
}

/** Sort links and a no-JavaScript filter form. */
export default function ListingFilters({ basePath, query, categories, fixedCategory }: ListingFiltersProps) {
  const active = activeFilterCount(query, fixedCategory);
  const clearHref = buildHref(basePath, { q: query.q, sort: query.sort === "newest" ? null : query.sort });
  const field = "h-11 w-full rounded-control border border-line bg-white px-3 text-[15px] text-ink focus:border-brand-600 focus:outline-none";

  return (
    <div className="mb-5 space-y-3">
      <ul className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Sort by">
        {SORTS.map((sort) => (
          <li key={sort.key}>
            <Link
              href={buildHref(basePath, listingParams(query, { fixedCategory }, { sort: sort.key === "newest" ? null : sort.key, page: null }))}
              aria-current={query.sort === sort.key ? "true" : undefined}
              className={query.sort === sort.key ? "chip chip-solid" : "chip"}
            >
              {sort.label}
            </Link>
          </li>
        ))}
      </ul>

      <details className="group rounded-card border border-line bg-white" open={active > 0}>
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-semibold text-ink">
          <span className="inline-flex items-center gap-2">
            <FilterIcon width={18} height={18} /> Filters{active > 0 ? ` (${active})` : ""}
          </span>
          <span className="text-muted group-open:hidden">Show</span>
          <span className="hidden text-muted group-open:inline">Hide</span>
        </summary>
        <form action={basePath} method="get" className="grid gap-4 border-t border-line p-4 sm:grid-cols-2 lg:grid-cols-4">
          {query.q && <input type="hidden" name="q" value={query.q} />}
          {query.sort !== "newest" && <input type="hidden" name="sort" value={query.sort} />}

          {!fixedCategory && categories.length > 0 && (
            <div>
              <label htmlFor="f-category" className="mb-1.5 block text-sm font-medium text-ink">Category</label>
              <select id="f-category" name="category" defaultValue={query.category ?? ""} className={field}>
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:col-span-1">
            <div>
              <label htmlFor="f-min" className="mb-1.5 block text-sm font-medium text-ink">Min price (৳)</label>
              <input id="f-min" name="min" type="number" inputMode="numeric" min={0} defaultValue={query.minPrice ?? ""} placeholder="0" className={field} />
            </div>
            <div>
              <label htmlFor="f-max" className="mb-1.5 block text-sm font-medium text-ink">Max price (৳)</label>
              <input id="f-max" name="max" type="number" inputMode="numeric" min={0} defaultValue={query.maxPrice ?? ""} placeholder="Any" className={field} />
            </div>
          </div>

          <label className="flex min-h-11 items-center gap-3 self-end text-sm font-medium text-ink">
            <input type="checkbox" name="stock" value="1" defaultChecked={query.inStock} className="h-5 w-5 accent-brand-700" />
            In stock only
          </label>

          <div className="flex items-end gap-3">
            <button type="submit" className="btn btn-primary flex-1">Apply</button>
            {active > 0 && <Link href={clearHref} className="btn btn-outline">Clear</Link>}
          </div>
        </form>
      </details>
    </div>
  );
}
