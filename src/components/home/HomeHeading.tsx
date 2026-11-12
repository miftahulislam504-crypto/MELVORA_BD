import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRightIcon } from "../icons";

/**
 * Section title used on the home page: a blue bar (or a small icon on a phone), the title, an optional line under it
 * and a "View all" link on the right.
 */
export default function HomeHeading({ id, title, subtitle, href, linkLabel = "View All", desktopLinkLabel, pill = false, icon, action }: { id?: string; title: string; subtitle?: string; href?: string; linkLabel?: string; desktopLinkLabel?: string; pill?: boolean; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4 md:mb-4">
      <div className="flex items-center gap-2.5">
        {icon ? <span className="md:hidden">{icon}</span> : null}
        <span aria-hidden="true" className={`h-6 w-1 shrink-0 rounded-full bg-brand-700 md:h-8 ${icon ? "hidden md:block" : ""}`} />
        <div>
          <h2 id={id} className="text-xl font-extrabold leading-tight text-ink md:text-2xl">{title}</h2>
          {subtitle && <p className="hidden text-sm text-muted md:block">{subtitle}</p>}
        </div>
      </div>
      {action}
      {href && (
        <Link
          href={href}
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold text-brand-700 hover:text-brand-800 ${pill ? "md:rounded-full md:border md:border-brand-100 md:bg-brand-50 md:px-4 md:py-2" : ""}`}
        >
          <span className={desktopLinkLabel ? "md:hidden" : ""}>{linkLabel}</span>
          {desktopLinkLabel && <span className="hidden md:inline">{desktopLinkLabel}</span>}
          <ArrowRightIcon width={16} height={16} />
        </Link>
      )}
    </div>
  );
}
