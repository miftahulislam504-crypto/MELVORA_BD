import { siteConfig } from "./config";
import { stripTags, truncate } from "./format";

export function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return new URL(path, siteConfig.url).toString();
}

export function websiteJsonLd() {
  const base = absoluteUrl("/");
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteConfig.name,
    url: base,
    potentialAction: {
      "@type": "SearchAction",
      target: `${absoluteUrl("/search")}?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export interface ProductLdInput {
  name: string;
  slug: string;
  productCode: string | null;
  descriptionHtml: string | null;
  images: string[];
  price: number | null;
  inStock: boolean;
}

/** schema.org Product. No ratings or reviews are included because the store has none. */
export function productJsonLd(p: ProductLdInput) {
  const description = truncate(stripTags(p.descriptionHtml), 500);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    ...(description ? { description } : {}),
    ...(p.images.length ? { image: p.images.map(absoluteUrl) } : {}),
    ...(p.productCode ? { sku: p.productCode } : {}),
    ...(p.price !== null
      ? {
          offers: {
            "@type": "Offer",
            url: absoluteUrl(`/product/${p.slug}`),
            priceCurrency: siteConfig.currency,
            price: String(p.price),
            itemCondition: "https://schema.org/NewCondition",
            availability: p.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          },
        }
      : {}),
  };
}

/** Private pages (cart, checkout, account, tracking) stay out of search results even after the site goes live. */
export const noIndex = { index: false, follow: false } as const;
