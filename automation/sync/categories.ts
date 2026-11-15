import { slugify } from "../lib/slug";

export interface CategoryRow {
  id: number;
  supplier_id: number;
  supplier_category_id: number | null;
  name: string;
  slug: string;
  is_visible: boolean;
}

export interface CategoryWrite {
  supplier_id: number;
  supplier_category_id: number;
  name: string;
  slug: string;
  is_visible: boolean;
}

export interface CategoryPlan {
  writes: CategoryWrite[];
  /** supplier category id -> categories.id for categories that reuse another supplier's row (same visible name). */
  linked: Map<number, number>;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Decide what to write for the categories one supplier's feed uses (pure, no database).
 * - A category you name in the config becomes visible under that name.
 * - If another supplier already has a visible category with that same name, the two share it,
 *   so the shop shows one "Women's Fashion", not one per supplier.
 * - A category you have not named is added hidden. It is labelled with the supplier's own name when the feed gives one.
 */
export function planCategories(
  rows: CategoryRow[],
  supplierId: number,
  seen: Iterable<number>,
  names: Record<string, string>,
  feedNames: Map<number, string> = new Map(),
): CategoryPlan {
  const own = new Map(rows.filter((r) => r.supplier_id === supplierId && r.supplier_category_id !== null).map((r) => [r.supplier_category_id as number, r]));
  const usedSlugs = new Set(rows.map((r) => r.slug));
  const unique = (base: string, id: number) => {
    let slug = usedSlugs.has(base) ? `${base}-${id}` : base;
    while (usedSlugs.has(slug)) slug += "-x";
    usedSlugs.add(slug);
    return slug;
  };

  const writes: CategoryWrite[] = [];
  const linked = new Map<number, number>();
  for (const id of seen) {
    const name = typeof names[String(id)] === "string" ? names[String(id)].trim() : "";
    const row = own.get(id);
    if (name) {
      if (row && row.is_visible && same(row.name, name)) continue; // already right
      const shared = rows.find((r) => r.supplier_id !== supplierId && r.is_visible && same(r.name, name));
      if (shared && (!row || !row.is_visible)) {
        linked.set(id, shared.id);
        continue;
      }
      writes.push({ supplier_id: supplierId, supplier_category_id: id, name, slug: row?.slug ?? unique(slugify(name) || `category-${id}`, id), is_visible: true });
    } else if (!row) {
      const label = feedNames.get(id)?.trim() || `Category ${id}`;
      writes.push({ supplier_id: supplierId, supplier_category_id: id, name: label, slug: unique(slugify(label) ? `${slugify(label)}-hidden` : `category-${id}`, id), is_visible: false });
    }
  }
  return { writes, linked };
}
