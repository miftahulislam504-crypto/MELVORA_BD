"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { validCloudflareToken, validPixelId } from "@/lib/analytics";

/** The standard Meta Pixel loader. The id is checked to be digits only before it gets here. */
const pixelSnippet = (id: string) =>
  `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${id}');fbq('track','PageView');`;

/**
 * Meta Pixel and Cloudflare Web Analytics, each only when its NEXT_PUBLIC_ variable is set at build time.
 * Never on the admin pages. The pixel counts the first page itself; later page changes inside the site are counted here.
 */
export default function Analytics() {
  const pathname = usePathname();
  const pixel = validPixelId(process.env.NEXT_PUBLIC_META_PIXEL_ID);
  const cloudflare = validCloudflareToken(process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN);
  const first = useRef(true);
  const isAdmin = pathname.startsWith("/admin");

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (pixel && !isAdmin && typeof window.fbq === "function") window.fbq("track", "PageView");
  }, [pathname, pixel, isAdmin]);

  if (isAdmin) return null;
  return (
    <>
      {pixel && <Script id="meta-pixel" strategy="afterInteractive">{pixelSnippet(pixel)}</Script>}
      {cloudflare && (
        <Script src="https://static.cloudflareinsights.com/beacon.min.js" strategy="afterInteractive" data-cf-beacon={JSON.stringify({ token: cloudflare })} />
      )}
    </>
  );
}
