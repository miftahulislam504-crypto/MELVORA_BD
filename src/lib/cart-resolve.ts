import type { CartLine } from "./cart";

/** The public fields of a product that the cart needs (from the public_products view). */
export interface ProductRow {
  id: string;
  slug: string;
  name: string;
  thumbnail_url: string | null;
  selling_price: number | null;
  compare_at_price: number | null;
  in_stock: boolean;
}

/** From the public_product_variants view. */
export interface VariantRow {
  id: number;
  product_id: string;
  option_name: string | null;
  option_value: string | null;
  in_stock: boolean;
}

export type LineStatus = "ok" | "unavailable" | "out_of_stock" | "variant_unavailable" | "variant_required";

export interface ResolvedLine {
  key: string;
  productId: string;
  status: LineStatus;
  name: string | null;
  slug: string | null;
  image: string | null;
  unitPrice: number | null;
  compareAt: number | null;
  variantLabel: string | null;
}

export const groupName = (v: Pick<VariantRow, "option_name">): string => v.option_name?.trim() || "Option";

/**
 * Decide, for each cart line, whether it can be ordered right now. The order of the checks and the rules
 * match create_order in supabase/migrations/0004_orders.sql, which makes the final decision when an order is placed.
 */
export function resolveCartLines(lines: Pick<CartLine, "key" | "productId" | "variantIds">[], products: ProductRow[], variants: VariantRow[]): ResolvedLine[] {
  const productById = new Map(products.map((p) => [p.id.toLowerCase(), p]));
  const variantsByProduct = new Map<string, VariantRow[]>();
  for (const v of variants) {
    if (!v.option_value) continue;
    const key = v.product_id.toLowerCase();
    variantsByProduct.set(key, [...(variantsByProduct.get(key) ?? []), v]);
  }

  return lines.map((line) => {
    const product = productById.get(line.productId.toLowerCase());
    if (!product) {
      return { key: line.key, productId: line.productId, status: "unavailable", name: null, slug: null, image: null, unitPrice: null, compareAt: null, variantLabel: null };
    }

    const available = variantsByProduct.get(product.id.toLowerCase()) ?? [];
    const selected = line.variantIds.map((id) => available.find((v) => v.id === id));
    const known = selected.filter((v): v is VariantRow => v !== undefined);
    const label =
      known.length > 0
        ? [...known].sort((a, b) => groupName(a).localeCompare(groupName(b)) || a.id - b.id).map((v) => `${groupName(v)}: ${v.option_value}`).join(", ")
        : null;

    let status: LineStatus = "ok";
    if (!product.in_stock) status = "out_of_stock";
    else if (product.selling_price === null || product.selling_price <= 0) status = "unavailable";
    else if (known.length !== selected.length || known.some((v) => !v.in_stock)) status = "variant_unavailable";
    else {
      const groups = new Set(available.map(groupName));
      const chosen = new Set(known.map(groupName));
      if (groups.size !== known.length || chosen.size !== known.length) status = "variant_required";
    }

    return {
      key: line.key,
      productId: line.productId,
      status,
      name: product.name,
      slug: product.slug,
      image: product.thumbnail_url,
      unitPrice: product.selling_price,
      compareAt: product.compare_at_price,
      variantLabel: label,
    };
  });
}

/** Sum of the lines that can be ordered. `quantities` maps a line key to its quantity. */
export function cartSubtotal(resolved: ResolvedLine[], quantities: Map<string, number>): number {
  return resolved.reduce((sum, r) => (r.status === "ok" && r.unitPrice !== null ? sum + r.unitPrice * (quantities.get(r.key) ?? 0) : sum), 0);
}
