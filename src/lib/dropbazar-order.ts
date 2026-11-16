import { normalizeBdPhone } from "./phone";

/**
 * Turning one of our orders into a DropbazarBD order (POST /api/v1/orders), without any network or database.
 * The rules here are what makes it safe to place an order by API: only a confirmed cash-on-delivery order whose every product
 * comes from DropbazarBD, with the customer's phone and place understood, and the totals identical on both sides.
 */

export interface PlaceableItem {
  name: string;
  quantity: number;
  /** What the customer pays per piece. DropbazarBD calls it reseller_price. */
  unitPrice: number;
  supplierSlug: string | null;
  /** DropbazarBD's own product id. */
  supplierProductId: number | null;
  /** The chosen options, e.g. Size 38. */
  options: { name: string; value: string }[];
}

export interface PlaceableOrder {
  orderNo: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: number;
  shippingFee: number;
  discount: number;
  total: number;
  customerName: string;
  customerPhone: string;
  customerNote: string | null;
  address: { district: string; area: string; addressLine: string };
  items: PlaceableItem[];
}

export type Check = { ok: true } | { ok: false; message: string };

const money = (n: number) => `৳${n.toLocaleString("en-US")}`;

export function checkPlaceable(order: PlaceableOrder): Check {
  if (order.status !== "confirmed") {
    return { ok: false, message: order.status === "pending" ? "Confirm the order with the customer first, then send it." : `This order is ${order.status.replace(/_/g, " ")}, so it cannot be sent now.` };
  }
  if (order.items.length === 0) return { ok: false, message: "The order has no products." };
  if (order.paymentMethod !== "cod" || order.paymentStatus !== "unpaid") {
    return { ok: false, message: "Only cash-on-delivery orders can be sent by API: DropbazarBD collects the cash. Place a prepaid order by hand." };
  }
  const others = [...new Set(order.items.filter((i) => i.supplierSlug !== "dropbazar").map((i) => i.supplierSlug ?? "an unknown supplier"))];
  if (others.length > 0) {
    return { ok: false, message: `This order also has products from ${others.join(", ")}. Orders split between suppliers are placed by hand for now.` };
  }
  const missing = order.items.find((i) => i.supplierProductId === null || !Number.isInteger(i.supplierProductId));
  if (missing) return { ok: false, message: `“${missing.name}” has no DropbazarBD product id (was it deleted?). Place this order by hand.` };
  if (order.items.some((i) => !(i.unitPrice > 0) || !Number.isInteger(i.quantity) || i.quantity < 1)) {
    return { ok: false, message: "An order line has a wrong price or quantity." };
  }
  if (!normalizeBdPhone(order.customerPhone)) return { ok: false, message: "The customer's phone number is not a valid Bangladesh mobile number." };
  if (order.address.addressLine.trim().length < 5) return { ok: false, message: "The delivery address is too short." };
  const expected = Math.round((order.subtotal + order.shippingFee - order.discount) * 100) / 100;
  if (Math.abs(expected - order.total) > 0.01) {
    return { ok: false, message: `The order totals do not add up (${money(order.subtotal)} + ${money(order.shippingFee)} − ${money(order.discount)} is not ${money(order.total)}). Check it first.` };
  }
  return { ok: true };
}

export interface Location {
  districtId: number;
  thanaId: number;
}

/** The body for POST /orders and POST /orders/preview. external_order_id is our order number: it is also DropbazarBD's idempotency key, so sending twice never makes two orders. */
export function buildOrderPayload(order: PlaceableOrder, location: Location): Record<string, unknown> {
  const note = [order.customerNote?.trim(), `MELVORA BD ${order.orderNo}`].filter(Boolean).join(" | ").slice(0, 250);
  const address = [order.address.addressLine.trim(), order.address.area.trim()].filter(Boolean).join(", ").slice(0, 250);
  return {
    external_order_id: order.orderNo,
    shipping_name: order.customerName.trim().slice(0, 100),
    shipping_phone: normalizeBdPhone(order.customerPhone) ?? order.customerPhone,
    shipping_address: address,
    district_id: location.districtId,
    thana_id: location.thanaId,
    shipping_charge: order.shippingFee,
    adv_charge: 0, // the customer pays the delivery fee in cash with the rest, so it stays inside the amount DropbazarBD collects
    discount_amount: order.discount,
    reseller_note: note,
    cart_items: order.items.map((item) => {
      const variant: Record<string, string> = {};
      for (const option of item.options) variant[option.name.trim().toLowerCase()] = option.value.trim();
      return {
        product_id: item.supplierProductId,
        quantity: item.quantity,
        reseller_price: item.unitPrice,
        ...(Object.keys(variant).length > 0 ? { variant } : {}),
      };
    }),
  };
}

// ---- Places -------------------------------------------------------------------------------------------------------------

export interface Named {
  id: number;
  name: string;
}

/** DropbazarBD lists places as data[] or data.data[], each with an id and a name. The exact field names are not in the docs, so look in the usual ones. */
export function parseNamedList(body: unknown): Named[] {
  const root = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const data = root.data;
  let list: unknown[] = [];
  if (Array.isArray(data)) list = data;
  else if (typeof data === "object" && data !== null) {
    const inner = data as Record<string, unknown>;
    list = [inner.data, inner.items, inner.districts, inner.thanas, inner.results].find(Array.isArray) as unknown[] ?? [];
  } else if (Array.isArray(root.districts)) list = root.districts;
  const out: Named[] = [];
  for (const raw of list) {
    if (typeof raw !== "object" || raw === null) continue;
    const r = raw as Record<string, unknown>;
    const id = Number(r.id);
    const name = [r.name, r.title, r.name_en, r.district_name, r.thana_name, r.upazila_name].find((v) => typeof v === "string" && v.trim() !== "");
    if (Number.isInteger(id) && typeof name === "string") out.push({ id, name: name.trim() });
  }
  return out;
}

const letters = (value: string) => value.toLowerCase().replace(/[’‘`']/g, "").replace(/[^\p{L}\p{N}]+/gu, "");

/** Spellings that differ between our list and DropbazarBD's. Each group is one district. */
const DISTRICT_SPELLINGS = [
  ["cumilla", "comilla"],
  ["chattogram", "chittagong", "chattagram"],
  ["barishal", "barisal"],
  ["jashore", "jessore"],
  ["bogura", "bogra"],
  ["coxsbazar", "coxbazar"],
  ["jhalokati", "jhalakathi", "jhalokathi", "jhalakati"],
  ["chapainawabganj", "nawabganj", "chapainababganj", "chapainawabgonj"],
  ["netrokona", "netrakona"],
  ["khagrachhari", "khagrachari", "khagrachhari"],
  ["lakshmipur", "laxmipur"],
  ["narsingdi", "narsinghdi", "narshingdi"],
  ["sirajganj", "sirajgonj"],
  ["habiganj", "hobiganj"],
  ["moulvibazar", "maulvibazar", "moulovibazar"],
  ["gopalganj", "gopalgonj"],
  ["munshiganj", "munshigonj"],
  ["brahmanbaria", "brahmonbaria"],
  ["narayanganj", "narayangonj"],
].map((group) => group.map(letters));

function nameKeys(name: string): Set<string> {
  const key = letters(name);
  const keys = new Set([key]);
  for (const group of DISTRICT_SPELLINGS) if (group.includes(key)) group.forEach((g) => keys.add(g));
  return keys;
}

export function matchDistrict(list: Named[], name: string): Named | null {
  const wanted = nameKeys(name);
  const hits = list.filter((d) => [...nameKeys(d.name)].some((k) => wanted.has(k)));
  return hits.length === 1 ? hits[0] : null;
}

const stripPlaceWords = (value: string) => letters(value).replace(/(upazila|upazilla|thana|ps|sadar|sador)$/u, "");

/** The customer typed a thana or upazila freely. A single clear match is used; anything else returns the list for a person to choose from. */
export function matchThana(list: Named[], typed: string): { match: Named | null; candidates: Named[] } {
  const wanted = letters(typed);
  const wantedBare = stripPlaceWords(typed);
  if (wanted.length >= 2) {
    const exact = list.filter((t) => letters(t.name) === wanted || stripPlaceWords(t.name) === wantedBare);
    if (exact.length === 1) return { match: exact[0], candidates: list };
    if (exact.length === 0 && wantedBare.length >= 4) {
      const partial = list.filter((t) => {
        const bare = stripPlaceWords(t.name);
        return bare.length >= 4 && (bare.includes(wantedBare) || wantedBare.includes(bare));
      });
      if (partial.length === 1) return { match: partial[0], candidates: list };
    }
  }
  return { match: null, candidates: list };
}

/** The cash amount DropbazarBD says it will collect, from a preview or an order response. Null when the answer does not carry one. */
export function readCodAmount(data: unknown): number | null {
  const asRecord = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
  const d = asRecord(data);
  const value = d.cod_amount ?? asRecord(d.totals).cod_amount;
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
