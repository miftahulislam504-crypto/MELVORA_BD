import type { Metadata } from "next";
import { notFound } from "next/navigation";
import JsonLd from "@/components/JsonLd";
import ListingView from "@/components/ListingView";
import { getCategories } from "@/lib/catalog";
import { categoryCopy } from "@/lib/category-copy";
import { parseListingQuery, type RawSearchParams } from "@/lib/listing";
import { breadcrumbJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<RawSearchParams> };

async function findCategory(slug: string) {
  return (await getCategories()).find((c) => c.slug === slug) ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const category = await findCategory(slug);
  if (!category) return { title: "Category not found" };
  return {
    title: category.name,
    description: categoryCopy(category.slug, category.name).description,
    alternates: { canonical: `/category/${category.slug}` },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const category = await findCategory(slug);
  if (!category) notFound();
  const query = parseListingQuery(await searchParams);
  const copy = categoryCopy(category.slug, category.name);

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Shop", path: "/shop" },
          { name: category.name, path: `/category/${category.slug}` },
        ])}
      />
      <ListingView
        basePath={`/category/${category.slug}`}
        query={query}
        title={category.name}
        intro={copy.intro}
        about={copy.about}
        fixedCategory={category}
        crumbs={[{ label: "Shop", href: "/shop" }, { label: category.name }]}
      />
    </>
  );
}
