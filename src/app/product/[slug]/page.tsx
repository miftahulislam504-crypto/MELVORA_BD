import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Breadcrumbs from "@/components/Breadcrumbs";
import JsonLd from "@/components/JsonLd";
import Price from "@/components/Price";
import ProductGallery from "@/components/ProductGallery";
import ProductGrid from "@/components/ProductGrid";
import ProductPurchase from "@/components/ProductPurchase";
import ProductViewTracker from "@/components/ProductViewTracker";
import SectionHeading from "@/components/SectionHeading";
import { pageWidth } from "@/components/ui";
import { getCategories, getProductBySlug, getProductExtras, getProductImages } from "@/lib/catalog";
import { siteConfig } from "@/lib/config";
import { stripTags, truncate } from "@/lib/format";
import { absoluteUrl, breadcrumbJsonLd, productJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return { title: "Product not found" };

  const images = await getProductImages(product.id);
  const image = images[0]?.url ?? product.thumbnail_url;
  const description = truncate(stripTags(product.description_html), 160) || `Buy ${product.name} at ${siteConfig.name}. Cash on delivery across Bangladesh.`;

  return {
    title: product.name,
    description,
    alternates: { canonical: `/product/${product.slug}` },
    openGraph: {
      type: "website",
      title: product.name,
      description,
      url: absoluteUrl(`/product/${product.slug}`),
      ...(image ? { images: [{ url: image, alt: product.name }] } : {}),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title: product.name, description },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  const [images, { variants, related }, categories] = await Promise.all([getProductImages(product.id), getProductExtras(product), getCategories()]);
  const category = categories.find((c) => c.id === product.category_id) ?? null;
  const gallery = images.length > 0 ? images : product.thumbnail_url ? [{ id: 0, url: product.thumbnail_url, thumb_url: null, sort_order: 0 }] : [];

  const crumbs = [
    { label: "Shop", href: "/shop" },
    ...(category ? [{ label: category.name, href: `/category/${category.slug}` }] : []),
    { label: product.name },
  ];

  return (
    <>
      <JsonLd
        data={productJsonLd({
          name: product.name,
          slug: product.slug,
          productCode: product.product_code,
          descriptionHtml: product.description_html,
          images: gallery.map((g) => g.url),
          price: product.selling_price,
          inStock: product.in_stock,
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Shop", path: "/shop" },
          ...(category ? [{ name: category.name, path: `/category/${category.slug}` }] : []),
          { name: product.name, path: `/product/${product.slug}` },
        ])}
      />

      <div className={`${pageWidth} py-6 sm:py-8`}>
        <Breadcrumbs items={crumbs} />

        <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
          <ProductGallery images={gallery} name={product.name} />

          <div>
            {category && (
              <Link href={`/category/${category.slug}`} className="text-sm font-semibold text-brand-700 hover:text-brand-800">
                {category.name}
              </Link>
            )}
            <h1 className="mt-1 text-2xl font-extrabold leading-tight text-ink sm:text-3xl">{product.name}</h1>
            {product.product_code && <p className="mt-1 text-sm text-muted">Code: {product.product_code}</p>}

            <div className="mt-4">
              <Price selling={product.selling_price} compareAt={product.compare_at_price} size="lg" />
              <p className={`mt-2 text-sm font-semibold ${product.in_stock ? "text-success" : "text-danger"}`}>{product.in_stock ? "In stock" : "Out of stock"}</p>
            </div>

            <div className="mt-6 border-t border-line pt-6">
              <ProductPurchase productId={product.id} price={product.selling_price ?? undefined} inStock={product.in_stock} variants={variants} />
              {product.selling_price !== null && <ProductViewTracker id={product.id} name={product.name} price={product.selling_price} />}
            </div>
          </div>
        </div>

        {/* description_html is sanitized during the supplier sync: simple tags only, no attributes, no scripts. */}
        {product.description_html && (
          <section aria-labelledby="desc-heading" className="mt-12 max-w-3xl">
            <h2 id="desc-heading" className="mb-4 text-xl font-bold text-ink">Description</h2>
            <div className="rich-text" dangerouslySetInnerHTML={{ __html: product.description_html }} />
          </section>
        )}

        {related.length > 0 && (
          <section aria-label="Related products" className="mt-14">
            <SectionHeading title="You may also like" href={category ? `/category/${category.slug}` : "/shop"} />
            <ProductGrid products={related} />
          </section>
        )}
      </div>
    </>
  );
}
