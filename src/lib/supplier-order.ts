import { formatPrice } from "./format";
import type { AdminOrder } from "./admin-orders";

/**
 * The details to type into the supplier's order form. Mohasagor's order API was not found, so this is a sheet to copy from.
 * An order with products from more than one supplier is split by supplier on the sheet.
 * If an order API turns up later, it can be called with the same fields.
 */

export interface SheetField {
  label: string;
  value: string;
}

export interface SheetItem {
  /** "1. Plain Tee: Size: M × 2" */
  title: string;
  /** Supplier product code and ids, to find the product quickly. */
  detail: string;
  /** Which supplier to order it from (null when unknown). */
  supplier: string | null;
}

export interface SupplierSheet {
  fields: SheetField[];
  items: SheetItem[];
  /** Things to check before ordering: stock, discontinued items, cost changes. */
  warnings: string[];
  /** Everything as plain text, for one-tap copy. */
  text: string;
  /** Names of the suppliers the order needs, in order of first appearance. More than one means: place one order with each. */
  suppliers: string[];
}

export function buildSupplierSheet(order: AdminOrder): SupplierSheet {
  const a = order.address;
  const fields: SheetField[] = [
    { label: "Name", value: order.customer.name },
    { label: "Phone", value: order.customer.phone },
    { label: "District", value: a.district },
    { label: "Thana / Upazila", value: a.area },
    { label: "Address", value: a.addressLine },
    { label: "Note", value: order.customerNote ?? "" },
  ];

  const warnings: string[] = [];
  const items: SheetItem[] = order.items.map((item, index) => {
    const title = `${index + 1}. ${item.name}${item.variantLabel ? `: ${item.variantLabel}` : ""} × ${item.quantity}`;
    const parts: string[] = [];
    if (item.product?.productCode) parts.push(`Code ${item.product.productCode}`);
    if (item.product?.supplierProductId != null) parts.push(`Product ID ${item.product.supplierProductId}`);
    const variantIds = item.variants.map((v) => v.supplierVariantId).filter((id): id is number => id !== null);
    if (variantIds.length > 0) parts.push(`Variant ID ${variantIds.join(", ")}`);

    if (!item.product) warnings.push(`${item.name}: this product no longer exists in the catalog.`);
    else {
      if (item.product.discontinued) warnings.push(`${item.name}: the supplier has discontinued it.`);
      else if (!item.product.inStock) warnings.push(`${item.name}: out of stock now.`);
      if (item.variants.some((v) => !v.inStock)) warnings.push(`${item.name}: the chosen option is out of stock now.`);
      const now = item.product.costPrice;
      if (now !== null) {
        if (now >= item.unitPrice) warnings.push(`${item.name}: the supplier cost is now ${formatPrice(now)}, at or above your selling price (${formatPrice(item.unitPrice)}). You would lose money.`);
        else if (item.unitCost !== null && now > item.unitCost) warnings.push(`${item.name}: the supplier cost rose from ${formatPrice(item.unitCost)} to ${formatPrice(now)}.`);
      }
    }
    return { title, detail: parts.join(" · "), supplier: item.product?.supplier?.name ?? null };
  });

  const suppliers = [...new Set(items.map((i) => i.supplier).filter((n): n is string => n !== null))];
  const mixed = suppliers.length > 1;
  if (mixed) {
    warnings.unshift(`This order has products from ${suppliers.length} suppliers (${suppliers.join(", ")}). Place one order with each, and write all the order numbers in the field below. The delivery fee is charged once, so decide which supplier collects it.`);
  }

  const cash = order.paymentStatus === "paid" ? "Already paid" : `${formatPrice(order.total)} (products ${formatPrice(order.subtotal)} + delivery ${formatPrice(order.shippingFee)})`;

  const productLines = (list: SheetItem[]) => list.map((i) => (i.detail ? `${i.title} (${i.detail})` : i.title));
  const productBlock = mixed
    ? [...suppliers, null].flatMap((name) => {
        const group = items.filter((i) => i.supplier === name);
        return group.length === 0 ? [] : [`[${name ?? "Supplier unknown"}]`, ...productLines(group)];
      })
    : productLines(items);

  // With several suppliers each one only collects for its own products.
  const perSupplier = mixed
    ? [
        "Products per supplier (before delivery):",
        ...[...suppliers, null].flatMap((name) => {
          const sum = order.items.reduce((total, it, index) => (items[index].supplier === name ? total + it.unitPrice * it.quantity : total), 0);
          return sum > 0 ? [`${name ?? "Supplier unknown"}: ${formatPrice(sum)}`] : [];
        }),
      ]
    : [];

  const text = [
    `Order ${order.orderNo}`,
    ...fields.filter((f) => f.value).map((f) => `${f.label}: ${f.value}`),
    "",
    "Products:",
    ...productBlock,
    "",
    ...perSupplier,
    `Cash to collect: ${cash}`,
  ].join("\n");

  return { fields, items, warnings, text, suppliers };
}
