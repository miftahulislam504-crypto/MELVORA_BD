/**
 * Groups look-alike products of one supplier: near-identical names AND the same price AND the same category.
 * DropbazarBD lists one item many times (one listing per design, colour or model), which floods the shop with copies.
 *
 * Nothing is merged in the database: every listing stays its own product, so orders, supplier ids and the supplier order sheet work as before.
 * Each product just gets a shared `group_key`. The shop then shows one card per group and, on the product page, lets the customer pick the other designs.
 *
 * Pure functions, no network and no database.
 */

export interface GroupInput {
  supplierProductId: number;
  name: string;
  categoryId: number | null;
  /** What the customer pays. Products without a price are never grouped. */
  sellingPrice: number | null;
  costPrice: number | null;
}

/** Two names are look-alikes when their word sets overlap at least this much (0-1). */
export const SIMILARITY_THRESHOLD = 0.75;

/** A group never holds more than this many products, so a sloppy match cannot swallow a whole category. */
export const MAX_GROUP_SIZE = 40;

/** Words that only tell one listing from the next (design number, colour, "model"), not what the product is. */
const NOISE = new Set([
  // English
  "design", "designs", "model", "models", "type", "types", "style", "styles", "no", "number", "code", "pcs", "pc", "piece", "pieces", "variant", "variants", "new", "latest", "best", "quality", "premium", "color", "colour", "colors", "colours", "and", "for", "the", "with", "of", "in",
  // colours
  "black", "white", "red", "blue", "green", "yellow", "pink", "purple", "orange", "grey", "gray", "brown", "navy", "maroon", "golden", "gold", "silver", "beige", "cream", "sky", "multicolor", "multicolour",
  // Bengali
  "ডিজাইন", "মডেল", "টাইপ", "স্টাইল", "নম্বর", "নং", "কোড", "পিস", "কালার", "রঙ", "নতুন", "কালো", "সাদা", "লাল", "নীল", "সবুজ", "হলুদ", "গোলাপি", "বেগুনি", "কমলা", "ধূসর", "বাদামি", "সোনালি", "রুপালি",
]);

/** The words that say what the product is: lower case, no punctuation, no numbers, no design/colour words. */
export function nameStem(name: string): string[] {
  const words = name
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
  const stem = new Set<string>();
  for (const word of words) {
    if (/^\p{N}+$/u.test(word)) continue; // 12, ১২, 007
    if (/^\p{N}+[a-z]{0,3}$/u.test(word)) continue; // 2pcs, 3x, 5m
    if (word.length < 2) continue;
    if (NOISE.has(word)) continue;
    stem.add(word);
  }
  return [...stem].sort();
}

/** Share of words two stems have in common (Jaccard). Two empty stems are not similar: such names say nothing about the product. */
export function similarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const inB = new Set(b);
  let shared = 0;
  for (const word of a) if (inB.has(word)) shared++;
  return shared / (a.length + b.length - shared);
}

/**
 * Returns supplierProductId -> group key, only for products that have at least one look-alike.
 * Products are compared inside one bucket (same category, same cost, same selling price), oldest id first.
 * Each product joins the first group whose first product it matches (no chains: A~B and B~C never pull A and C together).
 * The key names the group's oldest product, so it stays the same while that product exists.
 */
export function groupSimilar(items: GroupInput[]): Map<number, string> {
  const buckets = new Map<string, GroupInput[]>();
  for (const item of items) {
    if (item.sellingPrice === null || !(item.sellingPrice > 0)) continue;
    const key = `${item.categoryId ?? 0}|${item.costPrice ?? 0}|${item.sellingPrice}`;
    const list = buckets.get(key);
    if (list) list.push(item);
    else buckets.set(key, [item]);
  }

  const result = new Map<number, string>();
  for (const [bucketKey, list] of buckets) {
    if (list.length < 2) continue;
    const categoryId = bucketKey.split("|")[0];
    const sorted = [...list].sort((x, y) => x.supplierProductId - y.supplierProductId);
    const groups: { leader: number; stem: string[]; members: number[] }[] = [];
    for (const item of sorted) {
      const stem = nameStem(item.name);
      if (stem.length === 0) continue;
      let best: (typeof groups)[number] | null = null;
      let bestScore = 0;
      for (const g of groups) {
        if (g.members.length >= MAX_GROUP_SIZE) continue;
        const score = similarity(stem, g.stem);
        if (score >= SIMILARITY_THRESHOLD && score > bestScore) {
          best = g;
          bestScore = score;
        }
      }
      if (best) best.members.push(item.supplierProductId);
      else groups.push({ leader: item.supplierProductId, stem, members: [item.supplierProductId] });
    }
    for (const g of groups) {
      if (g.members.length < 2) continue;
      for (const id of g.members) result.set(id, `db${categoryId}-${g.leader}`);
    }
  }
  return result;
}

/** For the dry-run summary: the biggest groups with a few example names, so a person can check the matching by eye. */
export function describeGroups(keys: Map<number, string>, nameById: Map<number, string>, top = 8): { key: string; products: number; examples: string[] }[] {
  const byKey = new Map<string, number[]>();
  for (const [id, key] of keys) byKey.set(key, [...(byKey.get(key) ?? []), id]);
  return [...byKey.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, top)
    .map(([key, ids]) => ({ key, products: ids.length, examples: ids.slice(0, 3).map((id) => nameById.get(id) ?? String(id)) }));
}
