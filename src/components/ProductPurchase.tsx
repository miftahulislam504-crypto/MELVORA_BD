"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { addToCartParams, track } from "@/lib/analytics";
import { MAX_LINE_QUANTITY } from "@/lib/cart";
import { cart } from "@/lib/cart-store";
import type { ProductVariant } from "@/lib/catalog";
import { CheckIcon, InfoIcon } from "./icons";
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
          <legend className="mb-2 text-sm font-semibold text-ink">
            {group.name}
            {selected[group.name] !== undefined && (
              <span className="ml-2 font-normal text-muted">{group.options.find((o) => o.id === selected[group.name])?.value}</span>
            )}
          </legend>
          <div className="flex flex-wrap gap-2">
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
                  className={`min-h-11 min-w-11 rounded-control border px-3 text-sm font-medium transition-colors ${
                    active
                      ? "border-brand-700 bg-brand-700 text-white"
                      : option.inStock
                        ? "border-line bg-white text-ink hover:border-ink"
                        : "cursor-not-allowed border-line bg-surface text-muted line-through"
                  }`}
                >
                  {option.value}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      <div>
        <p className="mb-2 text-sm font-semibold text-ink">Quantity</p>
        <QuantityStepper value={quantity} onChange={setQuantity} label="this product" />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <button type="button" disabled={!inStock} onClick={() => submit(false)} className="btn btn-outline flex-1 disabled:cursor-not-allowed disabled:opacity-50">
          Add to Cart
        </button>
        <button type="button" disabled={!inStock} onClick={() => submit(true)} className="btn btn-primary flex-1 disabled:cursor-not-allowed disabled:opacity-50">
          Buy Now
        </button>
      </div>

      <div role="status" aria-live="polite">
        {notice?.kind === "success" || notice?.kind === "info" ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-brand-50 p-3 text-sm text-brand-800">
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
          <p className="flex items-start gap-2 rounded-control bg-red-50 p-3 text-sm text-danger">
            <InfoIcon className="mt-0.5 shrink-0" width={18} height={18} />
            <span>{notice.text}</span>
          </p>
        ) : !inStock ? (
          <p className="flex items-start gap-2 rounded-control bg-brand-50 p-3 text-sm text-brand-800">
            <InfoIcon className="mt-0.5 shrink-0" width={18} height={18} />
            <span>This product is currently out of stock.</span>
          </p>
        ) : (
          <p className="flex items-start gap-2 rounded-control bg-brand-50 p-3 text-sm text-brand-800">
            <InfoIcon className="mt-0.5 shrink-0" width={18} height={18} />
            <span>{missing.length > 0 ? `Choose ${missing.join(" and ")} to order.` : "Pay cash on delivery."}</span>
          </p>
        )}
      </div>
    </div>
  );
}
