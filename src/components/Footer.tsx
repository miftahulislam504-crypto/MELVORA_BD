import Image from "next/image";
import Link from "next/link";
import { getCategories } from "@/lib/catalog";
import { siteConfig } from "@/lib/config";
import { contactLines, POLICY_PAGES } from "@/lib/policies";
import InstallApp from "./InstallApp";
import { pageWidth } from "./ui";

export default async function Footer() {
  const categories = (await getCategories()).slice(0, 6);
  const contact = contactLines();
  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <div className={`${pageWidth} grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4`}>
        <div>
          <Image src={siteConfig.logo} alt={siteConfig.name} width={264} height={38} unoptimized className="h-6 w-auto" />
          <p className="mt-2 max-w-sm text-sm text-muted">{siteConfig.description}</p>
          {contact.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm text-muted">
              {contact.filter((line) => line.href).map((line) => (
                <li key={line.label}>
                  {line.label}: <a href={line.href ?? undefined} className="hover:text-ink">{line.value}</a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="text-sm font-semibold text-ink">Shop</p>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li><Link href="/shop" className="hover:text-ink">All products</Link></li>
            {categories.map((category) => (
              <li key={category.id}>
                <Link href={`/category/${category.slug}`} className="hover:text-ink">{category.name}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-ink">Ordering</p>
          <ul className="mt-3 space-y-2 text-sm text-muted">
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
          <ul className="mt-3 space-y-2 text-sm text-muted">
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
        <p className={`${pageWidth} py-4 text-xs text-muted`}>© {new Date().getFullYear()} {siteConfig.name}. All rights reserved.</p>
      </div>
    </footer>
  );
}
