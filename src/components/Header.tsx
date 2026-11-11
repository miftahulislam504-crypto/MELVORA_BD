import Image from "next/image";
import Link from "next/link";
import { getCategories } from "@/lib/catalog";
import { siteConfig } from "@/lib/config";
import CartLink from "./CartLink";
import { UserIcon } from "./icons";
import SearchForm from "./SearchForm";
import { pageWidth } from "./ui";

/**
 * The top bar (logo + search) sticks to the screen; the category strip scrolls away so it
 * does not use up space on a phone. No JavaScript is needed for any of it.
 */
export default async function Header() {
  const categories = await getCategories();
  return (
    <>
      <div className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
        <div className={`${pageWidth} flex flex-wrap items-center gap-x-6 gap-y-2 py-2.5 md:flex-nowrap md:py-3`}>
          <Link href="/" aria-label={`${siteConfig.name} home`} className="flex items-center">
            <Image src={siteConfig.logo} alt={siteConfig.name} width={264} height={38} priority unoptimized className="h-6 w-auto sm:h-7" />
          </Link>
          <div className="ml-auto flex items-center gap-1 md:order-last">
            <Link href="/account" aria-label="My account" className="flex h-11 w-11 items-center justify-center rounded-control text-ink hover:bg-surface">
              <UserIcon width={24} height={24} />
            </Link>
            <CartLink />
          </div>
          <SearchForm id="header-search" className="order-last w-full md:order-none md:max-w-xl md:flex-1" />
        </div>
      </div>
      <nav aria-label="Categories" className="border-b border-line bg-white">
        <ul className={`${pageWidth} flex items-center gap-2 overflow-x-auto py-2.5 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
          <li>
            <Link href="/shop" className="chip chip-solid">All products</Link>
          </li>
          {categories.map((category) => (
            <li key={category.id}>
              <Link href={`/category/${category.slug}`} className="chip">
                {category.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
