"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { addToCartParams, track } from "@/lib/analytics";
import { MAX_LINE_QUANTITY } from "@/lib/cart";
import { cart } from "@/lib/cart-store";
import type { ProductVariant } from "@/lib/catalog";
import { BoltIcon, CartIcon, CheckIcon, InfoIcon } from "./icons";
import QuantityStepper from "./QuantityStepper";

interface Group {
  name: string;
  options: { id: number; value: string; inStock: boolean }[];
}

type Notice = { kind: "error" | "success" | "info"; text: string } | null;

/**
 * Option and quantity selection, with Add to Cart and Buy Now.
 * Buy Now puts the item in the cart and goes straight to checkout (anything already in the cart goes with it).
 */
export default function ProductPurchase({ productId, price, inStock, variants }: { productId: string; price?: number; inStock: boolean; variants: ProductVariant[] }) {
  const router = useRouter();
  const groups = useMemo<Group[]>(() => {
    const map = new Map<string, Group>();
    for (const v of variants) {
      if (!v.option_value) continue;
      const name = v.option_name?.trim() || "Option";
      const group = map.get(name) ?? { name, options: [] };
      group.options.push({ id: v.id, value: v.option_value, inStock: v.in_stock });
      map.set(name, group);
    }
    return [...map.values()];
  }, [variants]);

  const [selected, setSelected] = useState<Record<string, number>>({});
  const [quantity, setQuantity] = useState(1);
  const [notice, setNotice] = useState<Notice>(null);

  const missing = groups.filter((g) => selected[g.name] === undefined).map((g) => g.name);

  function submit(buyNow: boolean) {
    if (!inStock) return;
    if (missing.length > 0) {
      setNotice({ kind: "error", text: `Please choose ${missing.join(" and ")} first.` });
      return;
    }
    const outcome = cart.add({ productId, variantIds: Object.values(selected), quantity });
    if (outcome === "full") {
      setNotice({ kind: "error", text: "Your cart is full. Please check out or remove an item first." });
      return;
    }
    track("AddToCart", addToCartParams(productId, price, quantity));
    if (buyNow) {
      router.push("/checkout");
      return;
    }
    setNotice(
      outcome === "capped"
        ? { kind: "info", text: `Your cart now has the most you can order of this item (${MAX_LINE_QUANTITY}).` }
        : { kind: "success", text: "Added to your cart." },
    );
  }

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <fieldset key={group.name}>
          <legend className="mb-2.5 flex items-baseline gap-2 text-sm font-bold text-ink">
            {group.name}
            {selected[group.name] !== undefined ? (
              <span className="font-medium text-brand-700">{group.options.find((o) => o.id === selected[group.name])?.value}</span>
            ) : (
              <span className="text-xs font-normal text-muted">Select one</span>
            )}
          </legend>
          <div className="flex flex-wrap gap-2.5">
            {group.options.map((option) => {
              const active = selected[group.name] === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={!option.inStock}
                  aria-pressed={active}
                  onClick={() => {
                    setSelected((s) => ({ ...s, [group.name]: option.id }));
                    setNotice(null);
                  }}
                  className={`min-h-11 min-w-12 rounded-xl border-2 px-4 text-sm font-semibold transition-all ${
                    active
                      ? "border-brand-700 bg-brand-700 text-white shadow-sm"
                      : option.inStock
                        ? "border-line bg-white text-ink hover:border-brand-700 hover:text-brand-700"
                        : "cursor-not-allowed border-dashed border-line bg-surface text-muted line-through"
                  }`}
                >
                  {option.value}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      <div className="flex items-center gap-4">
        <p className="text-sm font-bold text-ink">Quantity</p>
        <QuantityStepper value={quantity} onChange={setQuantity} label="this product" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" disabled={!inStock} onClick={() => submit(false)} className="btn btn-outline-brand min-h-[3.25rem] disabled:cursor-not-allowed disabled:opacity-50">
          <CartIcon width={20} height={20} />
          Add to Cart
        </button>
        <button type="button" disabled={!inStock} onClick={() => submit(true)} className="btn btn-primary min-h-[3.25rem] shadow-card disabled:cursor-not-allowed disabled:opacity-50">
          <BoltIcon width={20} height={20} fill="currentColor" strokeWidth={0} />
          Buy Now
        </button>
      </div>

      <div role="status" aria-live="polite">
        {notice?.kind === "success" || notice?.kind === "info" ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-50 p-3.5 text-sm text-brand-800 ring-1 ring-brand-100">
            <span className="flex items-center gap-2">
              <CheckIcon className="shrink-0" width={18} height={18} />
              {notice.text}
            </span>
            <span className="flex gap-4 font-semibold">
              <Link href="/cart" className="underline">View cart</Link>
              <Link href="/checkout" className="underline">Checkout</Link>
            </span>
          </div>
        ) : notice?.kind === "error" ? (
          <p className="flex items-start gap-2 rounded-xl bg-red-50 p-3.5 text-sm text-danger ring-1 ring-red-100">
            <InfoIcon className="mt-0.5 shrink-0" width={18} height={18} />
            <span>{notice.text}</span>
          </p>
        ) : !inStock ? (
          <p className="flex items-start gap-2 rounded-xl bg-surface p-3.5 text-sm text-muted ring-1 ring-line">
            <InfoIcon className="mt-0.5 shrink-0" width={18} height={18} />
            <span>This product is currently out of stock.</span>
          </p>
        ) : missing.length > 0 ? (
          <p className="flex items-start gap-2 text-sm text-muted">
            <InfoIcon className="mt-0.5 shrink-0" width={16} height={16} />
            <span>Choose {missing.join(" and ")} to order.</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
