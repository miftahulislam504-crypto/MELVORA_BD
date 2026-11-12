import Link from "next/link";
import type { FeatureItem } from "@/lib/home-content";
import FeatureIcon from "../FeatureIcon";

function Item({ item }: { item: FeatureItem }) {
  const body = (
    <>
      <FeatureIcon name={item.icon} width={40} height={40} strokeWidth={1.5} className="shrink-0 text-brand-700" />
      <span>
        <span className="block text-sm font-bold leading-tight text-ink">{item.title}</span>
        {item.text && <span className="mt-0.5 block text-xs text-muted">{item.text}</span>}
      </span>
    </>
  );
  return item.href ? (
    <Link href={item.href} className="flex items-center gap-3.5 px-5 py-4 hover:bg-white/60">{body}</Link>
  ) : (
    <div className="flex items-center gap-3.5 px-5 py-4">{body}</div>
  );
}

/** "Shopping benefits": the strip under the slider. Desktop only: on a phone the same promises are in the announcement bar. */
export default function BenefitsStrip({ items }: { items: FeatureItem[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label="Shopping benefits" className="hidden overflow-hidden rounded-card border border-brand-100/70 bg-gradient-to-r from-brand-50 to-brand-50/50 md:block">
      <ul className="grid divide-x divide-brand-100" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item, index) => (
          <li key={`${item.title}-${index}`}>
            <Item item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
