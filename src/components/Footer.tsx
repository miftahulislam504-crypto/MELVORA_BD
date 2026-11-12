import Image from "next/image";
import Link from "next/link";
import { siteConfig } from "@/lib/config";
import { contactLines, POLICY_PAGES } from "@/lib/policies";
import InstallApp from "./InstallApp";
import { pageWidth } from "./ui";

/** Compact footer: on a phone the logo and text sit on top and "Ordering" and "Help & policies" are side by side under them. */
export default function Footer() {
  const contact = contactLines();
  return (
    <footer className="mt-10 border-t border-line bg-surface md:mt-16">
      <div className={`${pageWidth} grid grid-cols-2 gap-x-6 gap-y-5 py-6 md:grid-cols-[1.4fr_1fr_1fr] md:gap-8 md:py-8`}>
        <div className="col-span-2 md:col-span-1">
          <Image src={siteConfig.logo} alt={siteConfig.name} width={264} height={38} unoptimized className="h-5 w-auto md:h-6" />
          <p className="mt-2 max-w-sm text-xs text-muted md:text-sm">{siteConfig.description}</p>
          {contact.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs text-muted md:mt-3 md:space-y-1 md:text-sm">
              {contact.filter((line) => line.href).map((line) => (
                <li key={line.label}>
                  {line.label}: <a href={line.href ?? undefined} className="hover:text-ink">{line.value}</a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="text-sm font-semibold text-ink">Ordering</p>
          <ul className="mt-2 space-y-1.5 text-xs text-muted md:text-sm">
            <li>Cash on delivery</li>
            <li>Delivery across Bangladesh</li>
            <li><Link href="/track" className="hover:text-ink">Track your order</Link></li>
            <li><Link href="/deals" className="hover:text-ink">Deals</Link></li>
            <li><Link href="/wishlist" className="hover:text-ink">Wishlist</Link></li>
            <li><Link href="/cart" className="hover:text-ink">Cart</Link></li>
            <li><Link href="/account" className="hover:text-ink">My account</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-ink">Help &amp; policies</p>
          <ul className="mt-2 space-y-1.5 text-xs text-muted md:text-sm">
            <li><Link href="/about" className="hover:text-ink">About us</Link></li>
            <li><Link href="/contact" className="hover:text-ink">Contact us</Link></li>
            {POLICY_PAGES.map((page) => (
              <li key={page.href}><Link href={page.href} className="hover:text-ink">{page.label}</Link></li>
            ))}
          </ul>
          <InstallApp />
        </div>
      </div>
      <div className="border-t border-line">
        <p className={`${pageWidth} py-3 text-[11px] text-muted md:py-4 md:text-xs`}>© {new Date().getFullYear()} {siteConfig.name}. All rights reserved.</p>
      </div>
    </footer>
  );
}
