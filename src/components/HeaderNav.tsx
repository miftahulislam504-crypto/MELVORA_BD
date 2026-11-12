"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDownIcon, MenuIcon } from "./icons";
import { pageWidth } from "./ui";

interface Props {
  categories: { slug: string; name: string }[];
}

/**
 * A button that opens a small list of links. The list is placed with `position: fixed` under the button, so it is never
 * cut off by the scrolling menu row. Closes on outside tap, Escape, scroll, resize and when a link is chosen.
 */
function Menu({ label, buttonClass, children, width = 260 }: { label: ReactNode; buttonClass: string; children: (close: () => void) => ReactNode; width?: number }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close);
    };
  }, [open]);

  function toggle() {
    if (!open && button.current) {
      const rect = button.current.getBoundingClientRect();
      const panelWidth = Math.min(width, window.innerWidth - 16);
      setPos({ top: rect.bottom + 8, left: Math.max(8, Math.min(rect.left, window.innerWidth - panelWidth - 8)) });
    }
    setOpen((o) => !o);
  }

  return (
    <>
      <button ref={button} type="button" aria-expanded={open} aria-haspopup="true" onClick={toggle} className={buttonClass}>
        {label}
      </button>
      {open && (
        <div ref={panel} style={{ top: pos.top, left: pos.left, width: Math.min(width, 9999), maxWidth: "calc(100vw - 1rem)" }} className="fixed z-50 max-h-[70vh] overflow-y-auto rounded-card border border-line bg-white p-2 shadow-pop">
          {children(() => setOpen(false))}
        </div>
      )}
    </>
  );
}

const itemClass = "flex min-h-11 items-center rounded-control px-3 text-sm font-medium text-ink hover:bg-brand-50";

/** The menu row under the header: All Categories, Home, Categories, Deals and the rest. Desktop only: on a phone the bottom bar and the search box do this job. */
export default function HeaderNav({ categories }: Props) {
  const pathname = usePathname();
  const is = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
  const linkClass = (href: string) =>
    `relative flex min-h-10 items-center whitespace-nowrap border-b-2 text-[13px] font-semibold transition-colors md:text-sm ${is(href) ? "border-brand-700 text-brand-700" : "border-transparent text-ink hover:text-brand-700"}`;

  const categoryList = (close: () => void) => (
    <ul>
      <li>
        <Link href="/shop" onClick={close} className={itemClass}>All products</Link>
      </li>
      {categories.map((category) => (
        <li key={category.slug}>
          <Link href={`/category/${category.slug}`} onClick={close} className={itemClass}>{category.name}</Link>
        </li>
      ))}
      {categories.length > 0 && (
        <li>
          <Link href="/categories" onClick={close} className={`${itemClass} text-brand-700`}>View all categories</Link>
        </li>
      )}
    </ul>
  );

  return (
    <nav aria-label="Main" className="hidden border-b border-line bg-brand-50/40 md:block">
      <div className={`${pageWidth} flex items-center justify-between gap-2 py-2 md:justify-start md:gap-x-9 md:py-2`}>
        <Menu
          width={280}
          buttonClass="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-brand-700 px-3 text-[13px] font-semibold text-white hover:bg-brand-800 md:h-10 md:gap-2 md:px-4 md:text-sm"
          label={
            <>
              <MenuIcon width={17} height={17} />
              All Categories
              <ChevronDownIcon width={14} height={14} />
            </>
          }
        >
          {categoryList}
        </Menu>

        <ul className="flex min-w-0 flex-1 items-center justify-between gap-x-2 md:flex-none md:justify-start md:gap-x-9">
          <li>
            <Link href="/" aria-current={pathname === "/" ? "page" : undefined} className={linkClass("/")}>Home</Link>
          </li>
          <li className="max-[379px]:hidden">
            <Menu buttonClass="flex min-h-10 items-center gap-0.5 whitespace-nowrap text-[13px] font-semibold text-ink hover:text-brand-700 md:text-sm" label={<>Categories<ChevronDownIcon width={15} height={15} /></>}>
              {categoryList}
            </Menu>
          </li>
          <li>
            <Link href="/deals" aria-current={is("/deals") ? "page" : undefined} className={`${linkClass("/deals")} gap-1.5`}>
              <span className="md:hidden">Deals</span>
              <span className="hidden md:inline">Flash Deals</span>
              <span className="hidden -translate-y-1.5 rounded-full bg-red-600 px-1.5 py-px text-[10px] font-bold leading-none text-white md:inline">Hot</span>
            </Link>
          </li>
          <li className="hidden md:block">
            <Link href="/shop" aria-current={pathname === "/shop" ? "page" : undefined} className={linkClass("/shop")}>New Arrivals</Link>
          </li>
          <li className="hidden md:block">
            <Link href="/about" aria-current={is("/about") ? "page" : undefined} className={linkClass("/about")}>About</Link>
          </li>
          <li className="hidden md:block">
            <Link href="/contact" aria-current={is("/contact") ? "page" : undefined} className={linkClass("/contact")}>Contact</Link>
          </li>
          <li className="md:hidden">
            <Menu width={200} buttonClass="flex min-h-10 items-center gap-0.5 whitespace-nowrap text-[13px] font-semibold text-ink hover:text-brand-700" label={<>More<ChevronDownIcon width={15} height={15} /></>}>
              {(close) => (
                <ul>
                  <li><Link href="/shop" onClick={close} className={itemClass}>New Arrivals</Link></li>
                  <li><Link href="/about" onClick={close} className={itemClass}>About</Link></li>
                  <li><Link href="/contact" onClick={close} className={itemClass}>Contact</Link></li>
                </ul>
              )}
            </Menu>
          </li>
        </ul>
      </div>
    </nav>
  );
}
