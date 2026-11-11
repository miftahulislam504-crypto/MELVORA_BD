import assert from "node:assert/strict";
import { test } from "node:test";
import type { AdminOrder } from "./admin-orders";
import { buildSupplierSheet } from "./supplier-order";

const base: AdminOrder = {
  orderNo: "MSB-1001", status: "confirmed", createdAt: "", updatedAt: "",
  customer: { name: "Rahim Uddin", phone: "01712345678", email: null },
  address: { division: "Dhaka", district: "Dhaka", area: "Mirpur", addressLine: "House 4, Road 2" },
  customerNote: "Call first", adminNote: null, paymentMethod: "cod", paymentStatus: "unpaid",
  subtotal: 1647, shippingFee: 60, discount: 0, total: 1707, fulfillmentCost: null, supplierOrderRef: null, trackingCode: null,
  items: [
    { name: "Sneaker", variantLabel: "Colour: Black, Size: 42", quantity: 1, unitPrice: 1299, unitCost: 900, thumbnailUrl: null,
      product: { slug: "sneaker", supplierProductId: 55, productCode: "SN-1", inStock: true, discontinued: false, visible: true, costPrice: 900 },
      variants: [{ supplierVariantId: 7, supplierAttributeId: 2, optionName: "Size", optionValue: "42", inStock: true }, { supplierVariantId: 9, supplierAttributeId: 3, optionName: "Colour", optionValue: "Black", inStock: true }] },
    { name: "Plain Tee", variantLabel: null, quantity: 2, unitPrice: 549, unitCost: 400, thumbnailUrl: null,
      product: { slug: "tee", supplierProductId: 12, productCode: null, inStock: true, discontinued: false, visible: true, costPrice: 400 }, variants: [] },
  ],
  events: [], margin: 0, marginIncomplete: false,
  riskFlags: [],
};

test("the sheet has what the supplier's form asks for", () => {
  const sheet = buildSupplierSheet(base);
  assert.deepEqual(sheet.fields.map((f) => f.label), ["Name", "Phone", "District", "Thana / Upazila", "Address", "Note"]);
  assert.equal(sheet.items[0].title, "1. Sneaker: Colour: Black, Size: 42 × 1");
  assert.equal(sheet.items[0].detail, "Code SN-1 · Product ID 55 · Variant ID 7, 9");
  assert.equal(sheet.items[1].detail, "Product ID 12");
  assert.deepEqual(sheet.warnings, []);
  for (const part of ["Order MSB-1001", "Phone: 01712345678", "Thana / Upazila: Mirpur", "Note: Call first", "2. Plain Tee × 2 (Product ID 12)", "Cash to collect: ৳1,707 (products ৳1,647 + delivery ৳60)"]) assert.ok(sheet.text.includes(part), part);
});

test("an empty note is left out of the text, and a paid order says so", () => {
  const sheet = buildSupplierSheet({ ...base, customerNote: null, paymentStatus: "paid" });
  assert.ok(!sheet.text.includes("Note:"));
  assert.ok(sheet.text.includes("Cash to collect: Already paid"));
});

test("it warns about everything that makes ordering unwise", () => {
  const sheet = buildSupplierSheet({
    ...base,
    items: [
      { ...base.items[0], product: { ...base.items[0].product!, inStock: false, costPrice: 950 } },
      { ...base.items[1], product: { ...base.items[1].product!, discontinued: true } },
      { ...base.items[1], name: "Gone", product: null },
      { ...base.items[1], name: "Loss", product: { ...base.items[1].product!, costPrice: 560 } },
      { ...base.items[0], name: "Option", variants: [{ ...base.items[0].variants[0], inStock: false }] },
    ],
  });
  const text = sheet.warnings.join("\n");
  for (const part of ["Sneaker: out of stock now", "Sneaker: the supplier cost rose from ৳900 to ৳950", "Plain Tee: the supplier has discontinued it", "Gone: this product no longer exists", "Loss: the supplier cost is now ৳560, at or above your selling price", "Option: the chosen option is out of stock"]) assert.ok(text.includes(part), part);
});
