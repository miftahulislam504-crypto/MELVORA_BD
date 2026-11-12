"use client";

import { useWishlistIds, wishlist } from "@/lib/wishlist-store";
import { HeartFilledIcon, HeartIcon } from "./icons";

/** The heart on a product card. Saves the product in this browser (no account needed). */
export default function WishlistButton({ productId, name, className = "" }: { productId: string; name: string; className?: string }) {
  const ids = useWishlistIds();
  const saved = Boolean(ids?.includes(productId.toLowerCase()));
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? `Remove ${name} from wishlist` : `Add ${name} to wishlist`}
      onClick={() => wishlist.toggle(productId)}
      className={`flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow-sm ring-1 ring-black/5 transition-colors hover:bg-white ${saved ? "text-sale" : "text-ink hover:text-sale"} ${className}`}
    >
      {saved ? <HeartFilledIcon width={20} height={20} /> : <HeartIcon width={20} height={20} />}
    </button>
  );
}
