import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { securityHeaders } from "./src/lib/security-headers";

initOpenNextCloudflareForDev();

// Sites allowed to show this one inside an iframe: the demo gallery (GitHub Pages) used to preview it for clients.
const GALLERY_ORIGINS = ["https://miftahulislam504-crypto.github.io"];

const headers = securityHeaders({
  frameAncestors: GALLERY_ORIGINS,
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  metaPixel: Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID),
  cloudflareAnalytics: Boolean(process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN),
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Product images are converted to WebP and resized during supplier sync (Phase 1),
  // so Next's runtime image optimizer (not free on Cloudflare) is not used.
  images: { unoptimized: true },
  async headers() {
    return [
      { source: "/:path*", headers },
      // The service worker file must always be re-checked, or a fixed worker would reach phones days late.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;
