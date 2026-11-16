import Image from "next/image";
import Link from "next/link";
import type { ProductSummary } from "@/lib/catalog";
import { discountPercent } from "@/lib/format";
import { CartIcon, ImageIcon } from "./icons";
import Price from "./Price";
import RatingStars from "./RatingStars";
import WishlistButton from "./WishlistButton";

const DEFAULT_SIZES = "(min-width: 1024px) 20vw, (min-width: 640px) 33vw, 50vw";

export default function ProductCard({ product, priority = false, sizes = DEFAULT_SIZES }: { product: ProductSummary; priority?: boolean; sizes?: string }) {
  const percent = product.discount_percent ?? discountPercent(product.selling_price, product.compare_at_price);
  return (
    <div className="group relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-white shadow-sm transition-shadow hover:shadow-card">
      <Link href={`/product/${product.slug}`} aria-label={product.name} className="flex flex-1 flex-col">
        <div className="relative aspect-square overflow-hidden bg-gradient-to-b from-brand-50/80 to-white">
          {product.thumbnail_url ? (
            <Image
              src={product.thumbnail_url}
              alt={product.name}
              fill
              sizes={sizes}
              priority={priority}
              className={`object-cover transition-transform duration-300 group-hover:scale-[1.03] ${product.in_stock ? "" : "opacity-60"}`}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-line">
              <ImageIcon width={40} height={40} />
            </div>
          )}
          {percent !== null && product.in_stock && (
            <span className="absolute left-2.5 top-2.5 rounded-full bg-brand-700 px-2.5 py-1 text-xs font-bold leading-none text-white">-{percent}%</span>
          )}
          {!product.in_stock && (
            <span className="absolute left-2.5 top-2.5 rounded-full bg-ink/85 px-2.5 py-1 text-xs font-semibold leading-none text-white">Out of stock</span>
          )}
          {product.group_size != null && product.group_size > 1 && (
            <span className="absolute bottom-2.5 left-2.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold leading-none text-ink shadow-sm ring-1 ring-line">{product.group_size} designs</span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-3 pb-3.5">
          <h3 className="line-clamp-2 font-sans text-sm font-semibold leading-5 tracking-normal text-ink">{product.name}</h3>
          <RatingStars average={product.rating_avg} count={product.rating_count} />
          <div className="mt-auto flex items-end justify-between gap-2 pt-1">
            <Price selling={product.selling_price} compareAt={product.compare_at_price} />
            {/* Looks like a button; the whole card opens the product page, where options (size, colour) are chosen. */}
            <span aria-hidden="true" className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white transition-colors group-hover:bg-brand-800 sm:h-10 sm:w-10">
              <CartIcon width={20} height={20} />
            </span>
          </div>
        </div>
      </Link>
      <WishlistButton productId={product.id} name={product.name} className="absolute right-2.5 top-2.5" />
    </div>
  );
}
