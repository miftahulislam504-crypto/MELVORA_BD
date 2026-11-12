import Link from "next/link";
import type { HomeContent } from "@/lib/home-content";
import FeatureIcon from "./FeatureIcon";
import { pageWidth } from "./ui";

/** The thin navy strip above the header. Its text and links come from Admin > Homepage. */
export default function AnnouncementBar({ content }: { content: HomeContent["announcement"] }) {
  const { enabled, items, links } = content;
  if (!enabled || items.length + links.length === 0) return null;
  // On a phone the strip has three equal cells: the first two messages and the first link.
  const cells = [
    ...items.slice(0, 2).map((i) => ({ icon: i.icon, label: i.text, href: null as string | null })),
    ...links.slice(0, 1).map((l) => ({ icon: l.icon, label: l.label, href: l.href })),
  ];
  return (
    <div className="bg-brand-800 text-white">
      <ul className={`${pageWidth} grid grid-cols-3 md:hidden`}>
        {cells.map((cell, index) => {
          const body = (
            <>
              <FeatureIcon name={cell.icon} width={22} height={22} className="shrink-0" />
              <span className="text-left text-[11.5px] font-medium leading-[1.2]">{cell.label}</span>
            </>
          );
          return (
            <li key={`${cell.label}-${index}`} className={`flex min-h-[3rem] items-center ${index > 0 ? "border-l border-white/25" : ""}`}>
              {cell.href ? (
                <Link href={cell.href} className="flex h-full w-full items-center justify-center gap-1.5 px-1.5">{body}</Link>
              ) : (
                <span className="flex h-full w-full items-center justify-center gap-1.5 px-1.5">{body}</span>
              )}
            </li>
          );
        })}
      </ul>
      <div className={`${pageWidth} hidden min-h-[2.25rem] items-center justify-between gap-6 text-[13px] md:flex`}>
        <ul className="flex items-center">
          {items.map((item, index) => (
            <li key={`${item.text}-${index}`} className={`flex items-center gap-2 py-1.5 ${index > 0 ? "ml-5 border-l border-white/30 pl-5" : ""}`}>
              <FeatureIcon name={item.icon} width={18} height={18} />
              {item.text}
            </li>
          ))}
        </ul>
        <ul className="flex items-center gap-6">
          {links.map((link, index) => (
            <li key={`${link.label}-${index}`}>
              <Link href={link.href} className="flex items-center gap-1.5 py-1.5 hover:underline">
                <FeatureIcon name={link.icon} width={17} height={17} />
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
