import Link from "next/link";
import { siteConfig } from "@/lib/config";
import type { FeatureItem } from "@/lib/home-content";
import FeatureIcon from "../FeatureIcon";

// Whole class names so Tailwind can see them.
const PHONE_COLUMNS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-3", 6: "grid-cols-3" };
const DESKTOP_COLUMNS: Record<number, string> = { 1: "md:grid-cols-1", 2: "md:grid-cols-2", 3: "md:grid-cols-3", 4: "md:grid-cols-4", 5: "md:grid-cols-5", 6: "md:grid-cols-3" };

/** The title with the shop's name in the brand colour, like "Why Choose MELVORA BD?". */
function Title({ text }: { text: string }) {
  const at = text.indexOf(siteConfig.name);
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <span className="text-brand-600">{siteConfig.name}</span>
      {text.slice(at + siteConfig.name.length)}
    </>
  );
}

function Tile({ item }: { item: FeatureItem }) {
  const body = (
    <>
      <FeatureIcon name={item.icon} width={32} height={32} strokeWidth={1.5} className="shrink-0 text-brand-700 md:h-10 md:w-10" />
      <span className="min-w-0">
        <span className="block text-[12px] font-semibold leading-tight text-ink md:text-sm md:font-bold">{item.title}</span>
        {item.text && <span className="mt-0.5 hidden text-xs text-muted md:block">{item.text}</span>}
      </span>
    </>
  );
  const className = "flex h-full flex-col items-center gap-2 rounded-card bg-brand-50/80 px-1.5 py-4 text-center ring-1 ring-brand-100/60 md:flex-row md:gap-3.5 md:px-5 md:py-5 md:text-left";
  return item.href ? <Link href={item.href} className={`${className} hover:bg-brand-50`}>{body}</Link> : <div className={className}>{body}</div>;
}

/** "Why choose MELVORA BD?": a centred title between two lines and a row of reasons. */
export default function WhyChoose({ title, items }: { title: string; items: FeatureItem[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="why-heading">
      <h2 id="why-heading" className="mb-4 flex items-center gap-3 text-lg font-extrabold text-ink md:gap-5 md:text-xl">
        <span aria-hidden="true" className="h-px flex-1 bg-brand-200/70" />
        <span className="text-center"><Title text={title} /></span>
        <span aria-hidden="true" className="h-px flex-1 bg-brand-200/70" />
      </h2>
      <ul className={`grid gap-2 md:gap-4 ${PHONE_COLUMNS[items.length] ?? "grid-cols-4"} ${DESKTOP_COLUMNS[items.length] ?? "md:grid-cols-4"}`}>
        {items.map((item, index) => (
          <li key={`${item.title}-${index}`}>
            <Tile item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
