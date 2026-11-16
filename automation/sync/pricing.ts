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

// ---------------------------------------------------------------------------------------------------------------------
// DropbazarBD price rule (tiered margin). Used for this supplier only; the shop-wide rule above is unchanged for everyone else.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * How much margin DropbazarBD's own suggested price leaves over our cost, and what margin we aim for in that case.
 * `from` is the supplier margin in percent at or above which the tier applies; the tiers are checked from the top.
 *   supplier margin 70% or more -> we aim for 50-55%
 *   60-69%                      -> 45-50%
 *   50-59%                      -> 35-45%
 *   40-49%                      -> 30-35%
 *   30-39%                      -> 30%
 * Products whose supplier margin is BELOW 30% (20, 22, 28, 29 percent ...) are left exactly as before: they keep the shop-wide rule.
 */
export const DROPBAZAR_TIERS: readonly { from: number; min: number; max: number }[] = [
  { from: 70, min: 50, max: 55 },
  { from: 60, min: 45, max: 50 },
  { from: 50, min: 35, max: 45 },
  { from: 40, min: 30, max: 35 },
  { from: 30, min: 30, max: 30 },
];

/** A product that follows the tier rule is never sold with less margin than this (percent over our cost). */
export const MIN_MARGIN_PERCENT = 30;

/** DropbazarBD's struck-through price is shown this many percent above the selling price (fixed per product, 30-60). */
export const DROPBAZAR_COMPARE_AT_MIN_PERCENT = 30;
export const DROPBAZAR_COMPARE_AT_MAX_PERCENT = 60;

/** Stable number in 0..n-1 from any numbers (here: cost and suggested price), so equal prices always get the same percent. */
const stablePickFrom = (n: number, ...parts: number[]) => {
  let h = 0x811c9dc5;
  for (const part of parts) {
    h ^= Math.round(part * 100) >>> 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % n;
};

/** Whole number made from cost and suggested price: look-alike products with equal prices get an equal struck-through percent. */
const priceSeed = (cost: number | null, suggested: number | null) => (Math.round((cost ?? 0) * 100) * 31 + Math.round((suggested ?? 0) * 100)) | 0;

/**
 * The margin (percent over cost) we aim for, from the supplier's own margin; null when the product is NOT on the tier rule
 * (no cost, no suggested price, or a supplier margin below 30 percent), so it keeps the shop-wide rule.
 */
export function targetMarginPercent(cost: number, suggested: number | null): number | null {
  if (!(cost > 0) || suggested === null || !(suggested > 0)) return null;
  // Rounded, so a supplier margin of exactly 70 percent is never read as 69.99999999999999 and dropped into the tier below.
  const supplierMargin = Math.round(((suggested - cost) / cost) * 100 * 10_000) / 10_000;
  const tier = DROPBAZAR_TIERS.find((t) => supplierMargin >= t.from);
  if (!tier) return null;
  // The same cost and suggested price always give the same percent, so look-alike products keep one price between syncs.
  const percent = tier.min + stablePickFrom(tier.max - tier.min + 1, cost, suggested);
  return Math.max(MIN_MARGIN_PERCENT, percent);
}

/**
 * DropbazarBD selling price.
 *  - Supplier margin 30% or more: our cost plus the tier's margin (see DROPBAZAR_TIERS), rounded UP to the next number ending in 9 (177 -> 179).
 *  - Anything else (below 30%, no suggested price, no cost): exactly the shop-wide rule, as before this change.
 * The struck-through price is shown 30-60 percent above the price the customer pays (above the base price on the shop-wide rule),
 * a fixed percent per product, rounded up to end in 9, when the price policy asks for one.
 */
export function computeDropbazarPricing(
  input: { cost: number | null; suggested: number | null },
  rule: PricingRule | null,
  policy: PricePolicy = DEFAULT_POLICY,
): Pricing {
  const { cost, suggested } = input;
  const seed = priceSeed(cost, suggested);
  const dropbazarPolicy: PricePolicy = { ...policy, compareAtMinPercent: DROPBAZAR_COMPARE_AT_MIN_PERCENT, compareAtMaxPercent: DROPBAZAR_COMPARE_AT_MAX_PERCENT };

  const percent = cost !== null ? targetMarginPercent(cost, suggested) : null;
  if (cost === null || percent === null) return computePricing({ id: seed, cost, suggested }, rule, dropbazarPolicy);

  // Whole-percent maths first, so 100 x 1.30 is 130 and not 130.00000000000003 (which would round up a whole step too far).
  const selling = ceilToEndNine(Math.round(cost * (100 + percent)) / 100);

  let compareAtPrice: number | null = null;
  if (dropbazarPolicy.showCompareAt) {
    const span = dropbazarPolicy.compareAtMaxPercent - dropbazarPolicy.compareAtMinPercent + 1;
    const extra = dropbazarPolicy.compareAtMinPercent + stablePick(seed, span);
    const compare = ceilToEndNine(Math.round(selling * (100 + extra)) / 100);
    compareAtPrice = compare > selling ? compare : null;
  }
  return { sellingPrice: selling, compareAtPrice, fixedBelowCost: false };
}
