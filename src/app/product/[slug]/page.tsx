import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import Breadcrumbs from "@/components/Breadcrumbs";
import JsonLd from "@/components/JsonLd";
import Price from "@/components/Price";
import ProductGallery from "@/components/ProductGallery";
import ProductGroupPicker from "@/components/ProductGroupPicker";
import ProductGrid from "@/components/ProductGrid";
import ProductPurchase from "@/components/ProductPurchase";
import ProductText from "@/components/ProductText";
import ProductViewTracker from "@/components/ProductViewTracker";
import WishlistButton from "@/components/WishlistButton";
import HomeHeading from "@/components/home/HomeHeading";
import { CashIcon, ReturnIcon, TruckIcon } from "@/components/icons";
import { pageWidth } from "@/components/ui";
import { getCategories, getProductBySlug, getProductExtras, getProductImages } from "@/lib/catalog";
import { siteConfig } from "@/lib/config";
import { discountPercent, formatPrice, stripTags, truncate } from "@/lib/format";
import { policyConfig } from "@/lib/policies";
import { absoluteUrl, breadcrumbJsonLd, productJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return { title: "Product not found" };

  const images = await getProductImages(product.id);
  const image = images[0]?.url ?? product.thumbnail_url;
  const description = product.seo_meta_description?.trim() || truncate(stripTags(product.seo_description_en || product.description_html), 160) || `Buy ${product.name} at ${siteConfig.name}. Cash on delivery across Bangladesh.`;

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

  const [images, { variants, related, siblings }, categories] = await Promise.all([getProductImages(product.id), getProductExtras(product), getCategories()]);
  const category = categories.find((c) => c.id === product.category_id) ?? null;
  const gallery = images.length > 0 ? images : product.thumbnail_url ? [{ id: 0, url: product.thumbnail_url, thumb_url: null, sort_order: 0 }] : [];

  const percent = discountPercent(product.selling_price, product.compare_at_price);
  const saving = percent !== null && product.selling_price !== null && product.compare_at_price !== null ? product.compare_at_price - product.selling_price : null;
  const { delivery, returns } = policyConfig;
  const assurances: { icon: ReactNode; title: string; text: string; href?: string }[] = [
    { icon: <CashIcon width={20} height={20} />, title: "Cash on delivery", text: "Pay when you receive" },
    { icon: <TruckIcon width={20} height={20} />, title: "Delivery", text: `Dhaka ${delivery.insideDhaka}, elsewhere ${delivery.outsideDhaka}`, href: "/delivery" },
    { icon: <ReturnIcon width={20} height={20} />, title: "Returns", text: `${returns.windowDays}-day return window`, href: "/returns" },
  ];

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
          descriptionHtml: product.seo_description_en || product.description_html,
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

      <div className="bg-gradient-to-b from-brand-50/40 via-white to-white">
        <div className={`${pageWidth} py-5 sm:py-8`}>
          <Breadcrumbs items={crumbs} />

          {/* grid-cols-1 is minmax(0, 1fr): without it the phone column grows to the widest child (a long sideways row) and the page is cut on the right. */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-12">
            <div className="min-w-0 lg:sticky lg:top-24">
              <ProductGallery
                images={gallery}
                name={product.name}
                overlay={
                  <>
                    {percent !== null && product.in_stock && (
                      <span className="absolute left-3 top-3 rounded-full bg-brand-700 px-3 py-1.5 text-xs font-bold leading-none text-white shadow-sm sm:text-sm">-{percent}%</span>
                    )}
                    {!product.in_stock && <span className="absolute left-3 top-3 rounded-full bg-ink/85 px-3 py-1.5 text-xs font-semibold leading-none text-white sm:text-sm">Out of stock</span>}
                    <WishlistButton productId={product.id} name={product.name} className="absolute right-3 top-3" />
                  </>
                }
              />
            </div>

            <div className="min-w-0 rounded-card border border-line bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {category && (
                  <Link href={`/category/${category.slug}`} className="inline-flex items-center rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100">
                    {category.name}
                  </Link>
                )}
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${product.in_stock ? "bg-green-50 text-success ring-green-100" : "bg-red-50 text-danger ring-red-100"}`}>
                  <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${product.in_stock ? "bg-success" : "bg-danger"}`} />
                  {product.in_stock ? "In stock" : "Out of stock"}
                </span>
              </div>

              <h1 className="mt-3 text-2xl font-extrabold leading-tight text-ink sm:text-[1.9rem]">{product.name}</h1>
              {product.product_code && <p className="mt-1.5 text-sm text-muted">Code: <span className="font-medium text-ink">{product.product_code}</span></p>}

              <div className="mt-5 rounded-2xl bg-gradient-to-r from-brand-50 to-brand-50/40 p-4 ring-1 ring-brand-100/70">
                <Price selling={product.selling_price} compareAt={product.compare_at_price} size="lg" />
                {saving !== null && <p className="mt-1.5 text-sm font-semibold text-success">You save {formatPrice(saving)}</p>}
                <p className="mt-1 text-xs text-muted">Cash on delivery, no advance payment needed.</p>
              </div>

              <ProductGroupPicker siblings={siblings} currentId={product.id} />

              <div className="mt-6">
                <ProductPurchase productId={product.id} price={product.selling_price ?? undefined} inStock={product.in_stock} variants={variants} />
                {product.selling_price !== null && <ProductViewTracker id={product.id} name={product.name} price={product.selling_price} />}
              </div>

              <ul className="mt-6 grid gap-2.5 border-t border-line pt-6 sm:grid-cols-3">
                {assurances.map((item) => {
                  const body = (
                    <>
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 ring-1 ring-brand-100">{item.icon}</span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold leading-tight text-ink">{item.title}</span>
                        <span className="mt-0.5 block text-xs leading-snug text-muted">{item.text}</span>
                      </span>
                    </>
                  );
                  return (
                    <li key={item.title}>
                      {item.href ? (
                        <Link href={item.href} className="flex h-full items-start gap-3 rounded-xl bg-surface/70 p-3 transition-colors hover:bg-brand-50">{body}</Link>
                      ) : (
                        <div className="flex h-full items-start gap-3 rounded-xl bg-surface/70 p-3">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          {/* The shop's own text (English, then Bengali) is shown when the content job has written it; otherwise the supplier's description. */}
          {product.seo_description_en ? (
            <section aria-labelledby="desc-heading" className="mt-10 rounded-card border border-line bg-white p-5 shadow-sm sm:mt-14 sm:p-8">
              <div className="mb-5 flex items-center gap-2.5">
                <span aria-hidden="true" className="h-6 w-1 rounded-full bg-brand-700 md:h-7" />
                <h2 id="desc-heading" className="text-xl font-extrabold text-ink md:text-2xl">Product Details</h2>
              </div>
              <ProductText text={product.seo_description_en} className="max-w-3xl" />
              {product.seo_description_bn && (
                <div lang="bn" className="mt-8 border-t border-line pt-6">
                  <h3 className="mb-3 text-lg font-extrabold text-ink">পণ্যের বিবরণ</h3>
                  <ProductText text={product.seo_description_bn} className="max-w-3xl" />
                </div>
              )}
            </section>
          ) : (
            product.description_html && (
              /* description_html is sanitized during the supplier sync: simple tags only, no attributes, no scripts. */
              <section aria-labelledby="desc-heading" className="mt-10 rounded-card border border-line bg-white p-5 shadow-sm sm:mt-14 sm:p-8">
                <div className="mb-5 flex items-center gap-2.5">
                  <span aria-hidden="true" className="h-6 w-1 rounded-full bg-brand-700 md:h-7" />
                  <h2 id="desc-heading" className="text-xl font-extrabold text-ink md:text-2xl">Product Details</h2>
                </div>
                <div className="rich-text max-w-3xl" dangerouslySetInnerHTML={{ __html: product.description_html }} />
              </section>
            )
          )}

          {related.length > 0 && (
            <section aria-labelledby="related-heading" className="mt-12 sm:mt-16">
              <HomeHeading id="related-heading" title="You may also like" href={category ? `/category/${category.slug}` : "/shop"} linkLabel="View All" />
              <ProductGrid products={related} />
            </section>
          )}
        </div>
      </div>
    </>
  );
}
