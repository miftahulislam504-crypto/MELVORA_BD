import assert from "node:assert/strict";
import { test } from "node:test";
import { buildOrderPayload, checkPlaceable, matchDistrict, matchThana, parseNamedList, readCodAmount, type PlaceableOrder } from "./dropbazar-order";

const order = (over: Partial<PlaceableOrder> = {}): PlaceableOrder => ({
  orderNo: "MSB-1042",
  status: "confirmed",
  paymentMethod: "cod",
  paymentStatus: "unpaid",
  subtotal: 1800,
  shippingFee: 100,
  discount: 0,
  total: 1900,
  customerName: "Rahim Uddin",
  customerPhone: "01700000000",
  customerNote: "Call before delivery",
  address: { district: "Dhaka", area: "Dhanmondi", addressLine: "House 12, Road 5" },
  items: [{ name: "Half Silk Blouse", quantity: 2, unitPrice: 900, supplierSlug: "dropbazar", supplierProductId: 42, options: [{ name: "Size", value: "38" }] }],
  ...over,
});

test("a confirmed cash-on-delivery order from DropbazarBD can be sent", () => {
  assert.deepEqual(checkPlaceable(order()), { ok: true });
});

test("refuses anything that is not safe to send by API, and says why", () => {
  const refused = (o: PlaceableOrder, re: RegExp) => {
    const c = checkPlaceable(o);
    assert.equal(c.ok, false);
    assert.match(c.ok ? "" : c.message, re);
  };
  refused(order({ status: "pending" }), /Confirm the order/);
  refused(order({ status: "sent_to_supplier" }), /sent to supplier/);
  refused(order({ paymentMethod: "bkash", paymentStatus: "paid" }), /cash-on-delivery/);
  refused(order({ paymentStatus: "paid" }), /cash-on-delivery/);
  refused(order({ items: [...order().items, { name: "Charger", quantity: 1, unitPrice: 500, supplierSlug: "mohasagor", supplierProductId: 14, options: [] }], subtotal: 2300, total: 2400 }), /mohasagor/);
  refused(order({ items: [{ ...order().items[0], supplierProductId: null }] }), /no DropbazarBD product id/);
  refused(order({ items: [{ ...order().items[0], supplierSlug: null }] }), /unknown supplier/);
  refused(order({ customerPhone: "12345" }), /phone/);
  refused(order({ address: { district: "Dhaka", area: "X", addressLine: "ab" } }), /address/);
  refused(order({ total: 1800 }), /do not add up/);
  refused(order({ items: [] }), /no products/);
});

test("a discount is part of the totals check", () => {
  assert.deepEqual(checkPlaceable(order({ discount: 100, total: 1800 })), { ok: true });
});

test("the payload carries our order number as external_order_id, the options, and the money", () => {
  const p = buildOrderPayload(order({ discount: 50, total: 1850 }), { districtId: 1, thanaId: 12 });
  assert.equal(p.external_order_id, "MSB-1042");
  assert.equal(p.shipping_phone, "01700000000");
  assert.equal(p.shipping_name, "Rahim Uddin");
  assert.equal(p.shipping_address, "House 12, Road 5, Dhanmondi");
  assert.equal(p.district_id, 1);
  assert.equal(p.thana_id, 12);
  assert.equal(p.shipping_charge, 100);
  assert.equal(p.adv_charge, 0);
  assert.equal(p.discount_amount, 50);
  assert.equal(p.reseller_note, "Call before delivery | MELVORA BD MSB-1042");
  assert.deepEqual(p.cart_items, [{ product_id: 42, quantity: 2, reseller_price: 900, variant: { size: "38" } }]);
});

test("a product without options has no variant key; two options both go in", () => {
  const plain = buildOrderPayload(order({ items: [{ ...order().items[0], options: [] }] }), { districtId: 1, thanaId: 1 });
  assert.deepEqual((plain.cart_items as object[])[0], { product_id: 42, quantity: 2, reseller_price: 900 });
  const two = buildOrderPayload(order({ items: [{ ...order().items[0], options: [{ name: "Size", value: "38" }, { name: "Color", value: "Red" }] }] }), { districtId: 1, thanaId: 1 });
  assert.deepEqual(((two.cart_items as { variant: object }[])[0]).variant, { size: "38", color: "Red" });
});

test("a Bengali or +880 phone is sent in local form", () => {
  assert.equal(buildOrderPayload(order({ customerPhone: "+8801700000000" }), { districtId: 1, thanaId: 1 }).shipping_phone, "01700000000");
});

test("reads lists of places in the usual shapes", () => {
  assert.deepEqual(parseNamedList({ success: true, data: [{ id: 1, name: "Dhaka" }, { id: "2", name: " Cumilla " }, { id: 3 }, "x"] }), [{ id: 1, name: "Dhaka" }, { id: 2, name: "Cumilla" }]);
  assert.deepEqual(parseNamedList({ data: { data: [{ id: 5, title: "Savar" }] } }), [{ id: 5, name: "Savar" }]);
  assert.deepEqual(parseNamedList({ data: { thanas: [{ id: 6, thana_name: "Gulshan" }] } }), [{ id: 6, name: "Gulshan" }]);
  assert.deepEqual(parseNamedList({ nothing: 1 }), []);
});

test("districts match across spellings, and never on a guess", () => {
  const list = [{ id: 1, name: "Dhaka" }, { id: 2, name: "Comilla" }, { id: 3, name: "Chittagong" }, { id: 4, name: "Cox's Bazar" }, { id: 5, name: "Bogra" }];
  assert.equal(matchDistrict(list, "Dhaka")?.id, 1);
  assert.equal(matchDistrict(list, "Cumilla")?.id, 2);
  assert.equal(matchDistrict(list, "Chattogram")?.id, 3);
  assert.equal(matchDistrict(list, "Cox's Bazar")?.id, 4);
  assert.equal(matchDistrict(list, "Bogura")?.id, 5);
  assert.equal(matchDistrict(list, "Sylhet"), null);
  assert.equal(matchDistrict([...list, { id: 9, name: "Dhaka" }], "Dhaka"), null); // two with one name: do not guess
});

test("a thana is matched when clear, otherwise a person chooses", () => {
  const list = [{ id: 10, name: "Dhanmondi" }, { id: 11, name: "Savar" }, { id: 12, name: "Mirpur" }, { id: 13, name: "Gulshan" }, { id: 14, name: "Uttara" }, { id: 15, name: "Uttar Khan" }];
  assert.equal(matchThana(list, "dhanmondi").match?.id, 10);
  assert.equal(matchThana(list, "Savar Upazila").match?.id, 11);
  assert.equal(matchThana(list, "Savar thana").match?.id, 11);
  assert.equal(matchThana(list, "Mirpur-10").match?.id, 12);
  assert.equal(matchThana(list, "Banani").match, null);
  assert.equal(matchThana(list, "x").match, null);
  assert.equal(matchThana(list, "Uttar").match, null); // Uttara or Uttar Khan: not clear
  assert.equal(matchThana(list, "Uttar").candidates.length, 6);
});

test("reads the cash amount from an order or a preview", () => {
  assert.equal(readCodAmount({ cod_amount: 1900 }), 1900);
  assert.equal(readCodAmount({ totals: { cod_amount: "1900.50" } }), 1900.5);
  assert.equal(readCodAmount({ subtotal: 1800 }), null);
  assert.equal(readCodAmount(null), null);
  assert.equal(readCodAmount({ cod_amount: "x" }), null);
});
