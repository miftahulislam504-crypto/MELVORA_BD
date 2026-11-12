import { siteConfig } from "./config";
import { stripTags, truncate } from "./format";
import { policyConfig } from "./policies";
import { shippingConfig } from "./shipping";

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

/** schema.org Organization for the home page: name, logo and whichever contact details are filled in config/policies.json. */
export function organizationJsonLd() {
  const { phone, email, facebookUrl } = policyConfig.contact;
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: siteConfig.name,
    url: absoluteUrl("/"),
    logo: absoluteUrl(siteConfig.logo),
    ...(facebookUrl ? { sameAs: [facebookUrl] } : {}),
    ...(phone || email
      ? {
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "customer service",
            areaServed: "BD",
            availableLanguage: ["en", "bn"],
            ...(phone ? { telephone: phone } : {}),
            ...(email ? { email } : {}),
          },
        }
      : {}),
  };
}

/** "2 to 4 working days" -> { min: 2, max: 4 }. null when the text has no range, so the delivery time is simply left out. */
export function transitDays(textValue: string): { min: number; max: number } | null {
  const m = /(\d+)\s*(?:to|-|\u2013)\s*(\d+)/i.exec(textValue);
  if (!m) return null;
  const min = Number(m[1]);
  const max = Number(m[2]);
  return min >= 0 && max >= min ? { min, max } : null;
}

function shippingDetails() {
  const build = (fee: number, region: { addressCountry: string; addressRegion?: string[] }, days: { min: number; max: number } | null) => ({
    "@type": "OfferShippingDetails",
    shippingRate: { "@type": "MonetaryAmount", value: fee, currency: siteConfig.currency },
    shippingDestination: { "@type": "DefinedRegion", ...region },
    ...(days ? { deliveryTime: { "@type": "ShippingDeliveryTime", transitTime: { "@type": "QuantitativeValue", minValue: days.min, maxValue: days.max, unitCode: "DAY" } } } : {}),
  });
  return [
    build(shippingConfig.insideDhakaFee, { addressCountry: "BD", addressRegion: shippingConfig.insideDhakaDistricts }, transitDays(policyConfig.delivery.insideDhaka)),
    build(shippingConfig.outsideDhakaFee, { addressCountry: "BD" }, transitDays(policyConfig.delivery.outsideDhaka)),
  ];
}

function returnPolicy() {
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "BD",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: policyConfig.returns.windowDays,
    merchantReturnLink: absoluteUrl("/returns"),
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
    brand: { "@type": "Brand", name: siteConfig.name },
    ...(p.price !== null
      ? {
          offers: {
            "@type": "Offer",
            url: absoluteUrl(`/product/${p.slug}`),
            priceCurrency: siteConfig.currency,
            price: String(p.price),
            itemCondition: "https://schema.org/NewCondition",
            availability: p.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
            shippingDetails: shippingDetails(),
            hasMerchantReturnPolicy: returnPolicy(),
          },
        }
      : {}),
  };
}

/** Private pages (cart, checkout, account, tracking) stay out of search results even after the site goes live. */
export const noIndex = { index: false, follow: false } as const;
