"use client";

import { MAX_LINE_QUANTITY } from "@/lib/cart";

interface QuantityStepperProps {
  value: number;
  onChange: (value: number) => void;
  /** Used in the button labels, for example the product name. */
  label?: string;
  min?: number;
  max?: number;
}

export default function QuantityStepper({ value, onChange, label = "item", min = 1, max = MAX_LINE_QUANTITY }: QuantityStepperProps) {
  return (
    <div className="inline-flex items-center rounded-xl border-2 border-line bg-white">
      <button type="button" aria-label={`Decrease quantity of ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} className="h-11 w-11 text-lg text-ink transition-colors hover:text-brand-700 disabled:text-line disabled:hover:text-line">
        −
      </button>
      <span aria-live="polite" className="w-10 text-center text-base font-bold">{value}</span>
      <button type="button" aria-label={`Increase quantity of ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} className="h-11 w-11 text-lg text-ink transition-colors hover:text-brand-700 disabled:text-line disabled:hover:text-line">
        +
      </button>
    </div>
  );
}
