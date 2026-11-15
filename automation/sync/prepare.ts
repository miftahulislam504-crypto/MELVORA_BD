import { createHash } from "node:crypto";
import { cleanDescription } from "../lib/html";
import { slugify } from "../lib/slug";
import type { NormalizedProduct } from "./normalize";
import { computePricing, type PricePolicy, type PricingRule } from "./pricing";

const INACTIVE_WORDS = new Set(["inactive", "disabled", "draft", "deleted", "hidden", "unpublished", "suspended"]);

export interface VariantLabel {
  name: string;
  value: string;
}

export interface PrepareContext {
  /** supplier category id -> our categories.id */
  categoryIds: Map<number, number>;
  /** our categories.id -> rule, plus key 0 for the global rule */
  rules: Map<number, PricingRule>;
  /** supplier variant id -> label (from config/variants.json) */
  variantLabels: Record<string, VariantLabel>;
  /** Supplier statuses that count as active. null = every status is active. */
  activeStatuses: Set<number> | null;
  maxImages: number;
  policy: PricePolicy;
  /** Short tag put in front of the supplier id in a new slug ("db" gives name-db42), so two suppliers never share a slug. */
  slugTag?: string;
}

export interface PreparedVariant {
  supplier_variant_id: number;
  supplier_attribute_id: number | null;
  option_name: string | null;
  option_value: string | null;
  /** Set only when the supplier reports stock per option. Left out = in stock. */
  in_stock?: boolean;
}

export interface PreparedProduct {
  supplierProductId: number;
  supplierCategoryId: number | null;
  candidateSlug: string;
  row: {
    category_id: number | null;
    product_code: string | null;
    name: string;
    description_html: string | null;
    supplier_price: number | null;
    supplier_discount: number | null;
    cost_price: number | null;
    suggested_price: number | null;
    selling_price: number | null;
    compare_at_price: number | null;
    supplier_status: number | null;
    in_stock: boolean;
    is_discontinued: boolean;
  };
  variants: PreparedVariant[];
  imagePaths: string[];
  unmappedVariantIds: number[];
  priceFixedBelowCost: boolean;
  hash: string;
}

/** Built from the name and code, not the supplier's slug: the supplier's slug can belong to an older name (a charger with a \"mens-winter-hoodie\" slug). */
function candidateSlug(n: NormalizedProduct, tag = ""): string {
  const id = `${tag}${n.supplierProductId}`;
  const codeSlug = n.productCode ? slugify(n.productCode) : "";
  const suffix = codeSlug ? `${tag}${codeSlug}` : id;
  const base = slugify(n.name).slice(0, 60).replace(/-+$/, "");
  return `${base || "product"}-${suffix}`;
}

export function prepareProduct(n: NormalizedProduct, ctx: PrepareContext): PreparedProduct {
  const categoryId = n.supplierCategoryId !== null ? (ctx.categoryIds.get(n.supplierCategoryId) ?? null) : null;
  const rule = (categoryId !== null ? ctx.rules.get(categoryId) : undefined) ?? ctx.rules.get(0) ?? null;

  const unmapped: number[] = [];
  const variants: PreparedVariant[] =
    n.namedVariants.length > 0
      ? n.namedVariants.map((v) => ({
          supplier_variant_id: v.id,
          supplier_attribute_id: null,
          option_name: v.name,
          option_value: v.value,
          ...(v.inStock === undefined ? {} : { in_stock: v.inStock }),
        }))
      : n.variantIds.map((id) => {
          const label = ctx.variantLabels[String(id)];
          if (!label) unmapped.push(id);
          return {
            supplier_variant_id: id,
            supplier_attribute_id: n.attributeId,
            option_name: label?.name ?? null,
            option_value: label?.value ?? null,
          };
        });

  const pricing = computePricing({ id: n.supplierProductId, cost: n.costPrice, suggested: n.suggestedPrice }, rule, ctx.policy);

  const textInactive = n.statusText !== null && INACTIVE_WORDS.has(n.statusText.toLowerCase());
  const isActive = !textInactive && (ctx.activeStatuses === null || n.statusText !== null || (n.supplierStatus !== null && ctx.activeStatuses.has(n.supplierStatus)));

  const row = {
    category_id: categoryId,
    product_code: n.productCode,
    name: n.name,
    description_html: cleanDescription(n.descriptionHtml),
    supplier_price: n.supplierPrice,
    supplier_discount: n.supplierDiscount,
    cost_price: n.costPrice,
    suggested_price: n.suggestedPrice,
    selling_price: pricing.sellingPrice,
    compare_at_price: pricing.compareAtPrice,
    supplier_status: n.supplierStatus,
    in_stock: n.stockAvailable ?? (n.stockQty === null ? true : n.stockQty > 0),
    is_discontinued: !isActive,
  };

  const imagePaths = n.imagePaths.slice(0, ctx.maxImages);
  const hash = createHash("sha256").update(JSON.stringify({ row, variants, imagePaths })).digest("hex");

  return {
    supplierProductId: n.supplierProductId,
    supplierCategoryId: n.supplierCategoryId,
    candidateSlug: candidateSlug(n, ctx.slugTag),
    row,
    variants,
    imagePaths,
    unmappedVariantIds: unmapped,
    priceFixedBelowCost: pricing.fixedBelowCost,
    hash,
  };
}
