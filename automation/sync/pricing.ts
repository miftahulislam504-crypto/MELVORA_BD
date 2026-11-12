export interface PricingRule {
  markupPercent: number;
  minMarginAmount: number;
  roundingStep: number;
}

/** Used only when the supplier gives no usable suggested price (or it would sell below cost). */
export const FALLBACK_RULE: PricingRule = { markupPercent: 30, minMarginAmount: 50, roundingStep: 10 };

/** Store-wide price policy. */
export interface PricePolicy {
  /** Subtracted from the base price before rounding to a 9 ending (560 - 10 = 550, shown as 549). */
  stepDown: number;
  /** Show a higher struck-through price next to the selling price. */
  showCompareAt: boolean;
  compareAtMinPercent: number;
  compareAtMaxPercent: number;
}

export const DEFAULT_POLICY: PricePolicy = { stepDown: 10, showCompareAt: true, compareAtMinPercent: 20, compareAtMaxPercent: 30 };

/** Largest whole number <= x that ends in 9 (550 -> 549, 40 -> 39). Never below 9. */
export const floorToEndNine = (x: number) => Math.max(9, Math.floor((x - 9) / 10) * 10 + 9);
/** Smallest whole number >= x that ends in 9 (672 -> 679). */
export const ceilToEndNine = (x: number) => Math.max(9, Math.ceil((x - 9) / 10) * 10 + 9);

/** Base prices at or below this get no step-down: 150 -> 149, 140 -> 139, 135 -> 129. */
const CHEAP_LIMIT = 150;
const sellFrom = (base: number, stepDown: number) => floorToEndNine(base <= CHEAP_LIMIT ? base : base - stepDown);

const roundUp = (value: number, step: number) => (step > 1 ? Math.ceil(value / step) * step : Math.ceil(value));

export function applyRule(cost: number, rule: PricingRule): number {
  const marked = Math.max(cost * (1 + rule.markupPercent / 100), cost + rule.minMarginAmount);
  return roundUp(marked, rule.roundingStep);
}

/** Stable number in 0..n-1 from the product id, so a product's struck-through price does not jump between syncs. */
const stablePick = (id: number, n: number) => (Math.imul(id, 2654435761) >>> 0) % n;

export interface Pricing {
  sellingPrice: number | null;
  compareAtPrice: number | null;
  /** True when the supplier's price would have sold at or below our cost and was replaced. */
  fixedBelowCost: boolean;
}

/**
 * Base price: an active pricing rule on our cost, else the supplier's reselling price, else a fallback markup on cost.
 * Selling price: base minus stepDown, rounded down to end in 9 (no stepDown when base <= 150).
 * Struck-through price: base plus 20-30 percent (fixed per product), rounded up to end in 9.
 */
export function computePricing(
  input: { id: number; cost: number | null; suggested: number | null },
  rule: PricingRule | null,
  policy: PricePolicy = DEFAULT_POLICY,
): Pricing {
  const { id, cost, suggested } = input;
  const hasCost = cost !== null && cost > 0;
  let base: number | null = null;
  if (rule && hasCost) base = applyRule(cost, rule);
  else if (suggested !== null && suggested > 0) base = suggested;
  else if (hasCost) base = applyRule(cost, FALLBACK_RULE);
  if (base === null) return { sellingPrice: null, compareAtPrice: null, fixedBelowCost: false };

  let selling = sellFrom(base, policy.stepDown);
  let fixedBelowCost = false;
  if (hasCost && selling <= cost) {
    base = applyRule(cost, FALLBACK_RULE);
    selling = sellFrom(base, policy.stepDown);
    fixedBelowCost = true;
  }

  let compareAtPrice: number | null = null;
  if (policy.showCompareAt) {
    const span = Math.max(0, policy.compareAtMaxPercent - policy.compareAtMinPercent) + 1;
    const percent = policy.compareAtMinPercent + stablePick(id, span);
    const compare = ceilToEndNine(base * (1 + percent / 100));
    compareAtPrice = compare > selling ? compare : null;
  }
  return { sellingPrice: selling, compareAtPrice, fixedBelowCost };
}
