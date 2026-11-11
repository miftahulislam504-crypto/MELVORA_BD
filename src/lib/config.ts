export const siteConfig = {
  name: "MIx Shop BD",
  tagline: "Quality products, delivered across Bangladesh.",
  description:
    "MIx Shop BD is an online store for everyday fashion, lifestyle and home products with cash on delivery and nationwide shipping.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  locale: "en-BD",
  currency: "BDT",
  themeColor: "#0b5d4b",
  // Search engines are kept out until you switch this on for launch: set NEXT_PUBLIC_SITE_INDEXABLE=true as a Build variable
  // in Cloudflare and redeploy. Anything else (or nothing) keeps the whole site noindex, robots.txt closed and the sitemap empty.
  indexable: process.env.NEXT_PUBLIC_SITE_INDEXABLE === "true",
} as const;
