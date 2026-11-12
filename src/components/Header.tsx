import Image from "next/image";
import Link from "next/link";
import { getCategories } from "@/lib/catalog";
import { siteConfig } from "@/lib/config";
import { getHomeData } from "@/lib/home";
import AnnouncementBar from "./AnnouncementBar";
import CartLink from "./CartLink";
import HeaderNav from "./HeaderNav";
import { UserIcon } from "./icons";
import SearchForm from "./SearchForm";
import { pageWidth } from "./ui";

/**
 * Announcement bar, then the top bar (logo, search, account, cart), then the menu row.
 * The top bar sticks to the screen; the announcement bar and the menu row scroll away so they do not use up space on a phone.
 */
export default async function Header() {
  const [categories, { content }] = await Promise.all([getCategories(), getHomeData()]);
  return (
    <>
      <AnnouncementBar content={content.announcement} />
      <div className="sticky top-0 z-40 bg-white/95 backdrop-blur md:border-b md:border-line">
        <div className={`${pageWidth} flex flex-wrap items-center gap-x-6 gap-y-3 py-3 md:flex-nowrap md:py-3`}>
          <Link href="/" aria-label={`${siteConfig.name} home`} className="flex shrink-0 items-center">
            <Image src={siteConfig.logo} alt={siteConfig.name} width={264} height={38} priority unoptimized className="h-7 w-auto md:h-8" />
          </Link>
          <div className="ml-auto flex items-center gap-1 md:order-last">
            <Link href="/account" aria-label="My account" className="flex h-11 w-11 items-center justify-center rounded-control text-ink hover:bg-surface">
              <UserIcon width={26} height={26} />
            </Link>
            <CartLink />
          </div>
          <SearchForm id="header-search" variant="header" className="order-last w-full md:order-none md:mx-auto md:max-w-2xl md:flex-1" />
        </div>
      </div>
      <HeaderNav categories={categories.map((c) => ({ slug: c.slug, name: c.name }))} />
    </>
  );
}
