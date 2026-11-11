export const siteConfig = {
  name: "MELVORA BD",
  tagline: "Quality products, delivered across Bangladesh.",
  description:
    "MELVORA BD is an online store for everyday fashion, lifestyle and home products with cash on delivery and nationwide shipping.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  locale: "en-BD",
  currency: "BDT",
  themeColor: "#001d6b",
  logo: "/brand/logo.svg",
  // Search engines are kept out until you switch this on for launch: set NEXT_PUBLIC_SITE_INDEXABLE=true as a Build variable
  // in Cloudflare and redeploy. Anything else (or nothing) keeps the whole site noindex, robots.txt closed and the sitemap empty.
  indexable: process.env.NEXT_PUBLIC_SITE_INDEXABLE === "true",
} as const;
