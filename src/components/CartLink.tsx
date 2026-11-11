"use client";

import Link from "next/link";
import { cartCount } from "@/lib/cart";
import { useCartLines } from "@/lib/cart-store";
import { CartIcon } from "./icons";

/** Header cart button with the number of items. Shows no number until the browser's cart has been read. */
export default function CartLink() {
  const lines = useCartLines();
  const count = lines ? cartCount(lines) : 0;
  return (
    <Link href="/cart" aria-label={count > 0 ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart"} className="relative flex h-11 w-11 items-center justify-center rounded-control text-ink hover:bg-surface">
      <CartIcon width={24} height={24} />
      {count > 0 && (
        <span className="absolute right-0 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-700 px-1 text-xs font-semibold text-white">{count > 99 ? "99+" : count}</span>
      )}
    </Link>
  );
}
