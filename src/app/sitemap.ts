import type { MetadataRoute } from "next";
import { getCategories, getSitemapProducts } from "@/lib/catalog";
import { siteConfig } from "@/lib/config";
import { POLICY_PAGES } from "@/lib/policies";
import { absoluteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Empty until NEXT_PUBLIC_SITE_INDEXABLE=true, matching the noindex setting.
  if (!siteConfig.indexable) return [];
  const [categories, products] = await Promise.all([getCategories(), getSitemapProducts()]);
  return [
    { url: absoluteUrl("/"), changeFrequency: "daily", priority: 1 },
    { url: absoluteUrl("/shop"), changeFrequency: "daily", priority: 0.9 },
    { url: absoluteUrl("/categories"), changeFrequency: "weekly", priority: 0.7 },
    { url: absoluteUrl("/deals"), changeFrequency: "daily", priority: 0.7 },
    { url: absoluteUrl("/about"), changeFrequency: "yearly", priority: 0.3 },
    { url: absoluteUrl("/contact"), changeFrequency: "yearly", priority: 0.3 },
    ...POLICY_PAGES.map((page) => ({ url: absoluteUrl(page.href), changeFrequency: "yearly" as const, priority: 0.3 })),
    ...categories.map((c) => ({ url: absoluteUrl(`/category/${c.slug}`), changeFrequency: "daily" as const, priority: 0.8 })),
    ...products.map((p) => ({ url: absoluteUrl(`/product/${p.slug}`), lastModified: p.updated_at, changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}
