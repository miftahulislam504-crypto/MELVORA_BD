"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWishlistIds } from "@/lib/wishlist-store";
import { GridIcon, HeartFilledIcon, HeartIcon, HomeFilledIcon, HomeIcon, TagIcon, UserIcon } from "./icons";

const ITEMS = [
  { href: "/", label: "Home", match: (p: string) => p === "/" },
  { href: "/categories", label: "Categories", match: (p: string) => p === "/categories" || p.startsWith("/category/") },
  { href: "/deals", label: "Deals", match: (p: string) => p === "/deals" },
  { href: "/wishlist", label: "Wishlist", match: (p: string) => p === "/wishlist" },
  { href: "/account", label: "Account", match: (p: string) => p.startsWith("/account") },
] as const;

/** The phone-only bar at the bottom of the screen. Hidden from the tablet size up, and on checkout screens. */
export default function BottomNav() {
  const pathname = usePathname();
  const saved = useWishlistIds();
  if (pathname.startsWith("/checkout") || pathname.startsWith("/order")) return null;
  return (
    <>
      {/* Keeps the end of every page (the footer) clear of the fixed bar. */}
      <div aria-hidden="true" className="h-[calc(4.25rem+env(safe-area-inset-bottom))] md:hidden" />
      <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/98 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-12px_rgb(0_14_56/0.35)] md:hidden">
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {ITEMS.map((item) => {
            const active = item.match(pathname);
            const count = item.href === "/wishlist" && saved ? saved.length : 0;
            const Icon = item.href === "/" ? (active ? HomeFilledIcon : HomeIcon) : item.href === "/categories" ? GridIcon : item.href === "/deals" ? TagIcon : item.href === "/wishlist" ? (active ? HeartFilledIcon : HeartIcon) : UserIcon;
            return (
              <li key={item.href}>
                <Link href={item.href} aria-current={active ? "page" : undefined} className={`relative flex h-[4.25rem] flex-col items-center justify-center gap-1 text-xs font-medium ${active ? "text-brand-700" : "text-ink"}`}>
                  <span className="relative">
                    <Icon width={26} height={26} />
                    {count > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-700 px-1 text-[10px] font-semibold text-white">{count > 99 ? "99+" : count}</span>
                    )}
                  </span>
                  {item.label}
                  {active && <span aria-hidden="true" className="absolute bottom-1 h-[3px] w-9 rounded-full bg-brand-700" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
