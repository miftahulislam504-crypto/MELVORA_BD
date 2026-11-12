import { discountPercent, formatPrice } from "@/lib/format";

interface PriceProps {
  selling: number | null;
  compareAt: number | null;
  size?: "sm" | "lg";
}

/** Selling price, with the struck-through price and discount badge when there is one. */
export default function Price({ selling, compareAt, size = "sm" }: PriceProps) {
  if (selling === null) return <p className="text-sm text-muted">Price on request</p>;
  const percent = discountPercent(selling, compareAt);
  const big = size === "lg";
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className={big ? "font-display text-3xl font-extrabold text-ink" : "font-display text-lg font-extrabold leading-none text-ink"}>{formatPrice(selling)}</span>
      {percent !== null && (
        <>
          <s className={big ? "text-lg text-muted" : "text-sm text-muted"} aria-label={`Regular price ${formatPrice(compareAt)}`}>
            {formatPrice(compareAt)}
          </s>
          {big && <span className="rounded-control bg-sale px-2 py-0.5 text-sm font-semibold text-white">-{percent}%</span>}
        </>
      )}
    </p>
  );
}
