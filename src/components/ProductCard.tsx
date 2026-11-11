import Image from "next/image";
import Link from "next/link";
import type { ProductSummary } from "@/lib/catalog";
import { discountPercent } from "@/lib/format";
import { ImageIcon } from "./icons";
import Price from "./Price";

export default function ProductCard({ product, priority = false }: { product: ProductSummary; priority?: boolean }) {
  const percent = discountPercent(product.selling_price, product.compare_at_price);
  return (
    <Link
      href={`/product/${product.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-white transition-shadow hover:shadow-card"
    >
      <div className="relative aspect-square overflow-hidden bg-surface">
        {product.thumbnail_url ? (
          <Image
            src={product.thumbnail_url}
            alt={product.name}
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            priority={priority}
            className={`object-cover transition-transform duration-300 group-hover:scale-[1.03] ${product.in_stock ? "" : "opacity-60"}`}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-line">
            <ImageIcon width={40} height={40} />
          </div>
        )}
        {percent !== null && product.in_stock && (
          <span className="absolute left-2 top-2 rounded-control bg-sale px-2 py-0.5 text-xs font-semibold text-white">-{percent}%</span>
        )}
        {!product.in_stock && (
          <span className="absolute left-2 top-2 rounded-control bg-ink/85 px-2 py-0.5 text-xs font-semibold text-white">Out of stock</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <h3 className="line-clamp-2 min-h-[2.5rem] font-sans text-sm font-medium leading-5 tracking-normal text-ink">{product.name}</h3>
        <Price selling={product.selling_price} compareAt={product.compare_at_price} />
      </div>
    </Link>
  );
}
