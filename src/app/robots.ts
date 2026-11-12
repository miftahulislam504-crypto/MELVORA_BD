import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/config";
import { absoluteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  // Keep everything out of search engines until launch (Phase 8).
  if (!siteConfig.indexable) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/search", "/cart", "/wishlist", "/checkout", "/account", "/order", "/track", "/admin"] },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
