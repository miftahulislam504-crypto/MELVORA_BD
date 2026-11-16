import Image from "next/image";
import Link from "next/link";
import type { GroupSibling } from "@/lib/catalog";
import { ImageIcon } from "./icons";

/**
 * The other designs, colours or models of the same product (look-alike products the shop shows as one card).
 * Every thumbnail opens that design's own product page, so its photos, stock and order details stay exactly its own.
 */
export default function ProductGroupPicker({ siblings, currentId }: { siblings: GroupSibling[]; currentId: string }) {
  if (siblings.length < 2) return null;
  return (
    <section aria-labelledby="designs-heading" className="mt-5">
      <h2 id="designs-heading" className="text-sm font-bold text-ink">
        Choose a design <span className="font-medium text-muted">({siblings.length} available)</span>
      </h2>
      <ul className="mt-2.5 flex gap-2.5 overflow-x-auto pb-1.5 [scrollbar-width:thin]">
        {siblings.map((item, index) => {
          const current = item.id === currentId;
          return (
            <li key={item.id} className="shrink-0">
              <Link
                href={`/product/${item.slug}`}
                aria-label={`${item.name}${item.in_stock ? "" : " (out of stock)"}`}
                aria-current={current ? "true" : undefined}
                className={`relative block h-16 w-16 overflow-hidden rounded-xl bg-white ring-2 transition-shadow sm:h-[4.5rem] sm:w-[4.5rem] ${current ? "ring-brand-700" : "ring-line hover:ring-brand-300"}`}
              >
                {item.thumbnail_url ? (
                  <Image src={item.thumbnail_url} alt="" fill sizes="72px" className={`object-cover ${item.in_stock ? "" : "opacity-50"}`} />
                ) : (
                  <span className="flex h-full items-center justify-center text-line">
                    <ImageIcon width={24} height={24} />
                  </span>
                )}
                <span className="absolute bottom-0 left-0 rounded-tr-md bg-ink/70 px-1.5 text-[10px] font-semibold leading-4 text-white">{index + 1}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
