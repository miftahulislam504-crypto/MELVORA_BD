import Link from "next/link";
import type { HomeContent } from "@/lib/home-content";
import FeatureIcon from "./FeatureIcon";
import { pageWidth } from "./ui";

/** The thin navy strip above the header. Desktop only: it is hidden on a phone. Its text and links come from Admin > Homepage. */
export default function AnnouncementBar({ content }: { content: HomeContent["announcement"] }) {
  const { enabled, items, links } = content;
  if (!enabled || items.length + links.length === 0) return null;
  return (
    <div className="hidden bg-brand-800 text-white md:block">
      <div className={`${pageWidth} flex min-h-[2.25rem] items-center justify-between gap-6 text-[13px]`}>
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
