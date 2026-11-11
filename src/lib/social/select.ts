import { discountPercent } from "../format";
import type { Candidate } from "./types";

/**
 * Which product to post next. Pure functions: easy to test, and the weights are all in one place.
 * The database already removed products that are hidden, out of stock, unpriced, without a picture or posted recently;
 * this ranks what is left: discounted and new products first, with some variety and a little luck.
 */

export interface RankOptions {
  now: number;
  /** A product is "new" for this many days after it was added. */
  newDays: number;
  /** Category ids of the most recent posts, newest first (null = no category). Used to avoid posting the same kind of thing again and again. */
  recentCategoryIds: (number | null)[];
  /** Whether the discount may be shown; when it may not, a discount earns no preference. */
  showDiscount: boolean;
  random?: () => number;
}

/** A product we could actually make a post for. */
export function isEligible(c: Candidate): boolean {
  return Number.isFinite(c.sellingPrice) && c.sellingPrice > 0 && c.name.trim().length > 0 && c.imageUrl.trim().length > 0 && c.slug.trim().length > 0;
}

export function candidateDiscount(c: Candidate, showDiscount: boolean): number | null {
  return showDiscount ? discountPercent(c.sellingPrice, c.compareAtPrice) : null;
}

export function scoreCandidate(c: Candidate, o: RankOptions): number {
  let score = 0;
  const pct = candidateDiscount(c, o.showDiscount);
  if (pct) score += Math.min(pct, 50);

  const ageDays = (o.now - Date.parse(c.createdAt)) / 86_400_000;
  if (o.newDays > 0 && Number.isFinite(ageDays) && ageDays <= o.newDays) score += 30 + (1 - Math.max(0, ageDays) / o.newDays) * 10;

  if (c.categoryId !== null) {
    const penalty = [30, 15, 5];
    for (let i = 0; i < penalty.length; i++) if (o.recentCategoryIds[i] === c.categoryId) score -= penalty[i];
  }

  if (c.isMirrored) score += 5;
  score += (o.random ?? Math.random)() * 10;
  return score;
}

/** Best first. Products that cannot be posted are left out. */
export function rankCandidates(candidates: Candidate[], o: RankOptions): Candidate[] {
  return candidates
    .filter(isEligible)
    .map((c) => ({ c, score: scoreCandidate(c, o) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.c);
}
