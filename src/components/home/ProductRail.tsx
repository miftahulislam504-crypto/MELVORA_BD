import type { ProductSummary } from "@/lib/catalog";
import ProductCard from "../ProductCard";
import ScrollRow from "./ScrollRow";

/**
 * Products in a row. On a phone: two cards per row (the first `mobileLimit`). From the tablet size up: one row that scrolls sideways
 * with arrow buttons, three cards in view on a tablet and five on a desktop. It is one list, so nothing is drawn twice.
 */
export default function ProductRail({ products, label, mobileLimit = 4, eagerCount = 0 }: { products: ProductSummary[]; label: string; mobileLimit?: number; eagerCount?: number }) {
  return (
    <ScrollRow
      label={label}
      listClass="grid grid-cols-2 gap-3 md:-my-3 md:flex md:snap-x md:gap-4 md:overflow-x-auto md:py-3 md:[scrollbar-width:none] md:[&::-webkit-scrollbar]:hidden"
    >
      {products.map((product, index) => (
        <li key={product.id} className={`${index >= mobileLimit ? "hidden md:block" : ""} md:w-[calc((100%-2rem)/3)] md:shrink-0 md:snap-start lg:w-[calc((100%-4rem)/5)]`}>
          <ProductCard product={product} priority={index < eagerCount} sizes="(min-width: 1024px) 20vw, (min-width: 768px) 33vw, 50vw" />
        </li>
      ))}
    </ScrollRow>
  );
}
