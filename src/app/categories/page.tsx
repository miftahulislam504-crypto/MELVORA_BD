import type { Metadata } from "next";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import EmptyState from "@/components/EmptyState";
import { CategoryIcon } from "@/components/home/CategoryTiles";
import { pageWidth } from "@/components/ui";
import { getCategories } from "@/lib/catalog";
import { productCountLabel } from "@/lib/home-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "All categories",
  description: "Shop MELVORA BD by category: fashion, gadgets, home and lifestyle, kids and more, with cash on delivery across Bangladesh.",
  alternates: { canonical: "/categories" },
};

export default async function CategoriesPage() {
  const categories = await getCategories();
  return (
    <div className={`${pageWidth} py-6 sm:py-8`}>
      <Breadcrumbs items={[{ label: "Categories" }]} />
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">All categories</h1>
      <p className="mt-1 text-sm text-muted">Find your favourite category</p>
      <div className="mt-5">
        {categories.length === 0 ? (
          <EmptyState title="Categories are on the way" text="We are getting the catalogue ready. Please check back soon." action={{ href: "/shop", label: "Browse all products" }} />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-6">
            {categories.map((category) => (
              <li key={category.id}>
                <Link
                  href={`/category/${category.slug}`}
                  className="flex h-full flex-col items-center gap-2.5 rounded-card border border-brand-100/70 bg-gradient-to-b from-brand-50 to-brand-50/60 px-3 py-6 text-center text-brand-700 transition-colors hover:border-brand-700"
                >
                  <CategoryIcon category={category} size={40} />
                  <span className="text-sm font-semibold leading-tight text-ink">{category.name}</span>
                  {category.productCount !== null && <span className="text-xs leading-none text-muted">{productCountLabel(category.productCount)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
