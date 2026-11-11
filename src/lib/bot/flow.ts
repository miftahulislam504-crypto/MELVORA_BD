import { computeShipping } from "../shipping";
import { cleanLine, cleanName, detectDistrict, findPhone, isNo, isYes, parseChoice, parseQuantity, wantsCancel, wantsHuman } from "./text";
import type { BotReply, Draft, FlowState, OptionGroup, ProductFacts } from "./types";

/**
 * The order conversation in Messenger, as a small state machine. Pure: it takes what the person said and the saved state and
 * returns the new state, what to say, and (sometimes) something for the caller to do. It never touches the database, never
 * invents a price (the price in the draft was read from the database when the order started) and never places the order by itself.
 *
 * Steps: choose product (only after a search with several matches) > options (Size, Colour) > quantity > name > mobile > district
 * > thana/upazila > address > confirm. "বাতিল" / cancel works at every step, so does asking for a person.
 */

export const MAX_QTY = 10;
/** Wrong answers in a row on one step before the bot hands over to a person instead of asking again. */
export const MAX_BAD = 3;

export const taka = (n: number): string => `৳${n}`;

export const HANDOFF_REPLY: BotReply = { text: "আপনার মেসেজ আমাদের একজন প্রতিনিধিকে জানানো হয়েছে। তিনি এখানেই আপনাকে উত্তর দেবেন। অনুগ্রহ করে অপেক্ষা করুন।" };
export const STUCK_REPLY: BotReply = { text: "দুঃখিত, আমি ঠিক বুঝতে পারছি না। আপনার মেসেজ আমাদের একজন প্রতিনিধিকে জানানো হয়েছে, তিনি এখানেই আপনাকে উত্তর দেবেন।" };
export const CANCELLED_REPLY: BotReply = { text: "ঠিক আছে, অর্ডার বাতিল করা হয়েছে। আবার অর্ডার করতে চাইলে পণ্যের নাম, কোড বা লিংক পাঠান।" };

export type FlowAction =
  | { type: "place_order" }
  | { type: "load_product"; productId: string; then: "info" | "order" }
  | { type: "handoff"; reason: "human_requested" | "bot_stuck" }
  | { type: "cancelled" };

export interface FlowResult {
  state: FlowState;
  replies: BotReply[];
  action?: FlowAction;
}

export interface FlowInput {
  text: string;
  payload: string | null;
}

export const IDLE: FlowState = { step: "idle" };

/* ------------------------------------------------------------------ pieces of text */

const cancelOnly = { title: "বাতিল", payload: "CANCEL" };

function optionPrompt(group: OptionGroup, intro = ""): BotReply {
  const lines = group.options.map((o, i) => `${i + 1}. ${o.value}`);
  return {
    text: `${intro}${group.name} বেছে নিন (নম্বর বা নাম লিখুন):\n${lines.join("\n")}`,
    quickReplies: [...group.options.slice(0, 12).map((o) => ({ title: o.value, payload: `OPT:${o.id}` })), cancelOnly],
  };
}

function quantityPrompt(intro = ""): BotReply {
  return { text: `${intro}কয়টি নিতে চান? (১ থেকে ${MAX_QTY}-এর মধ্যে সংখ্যা লিখুন)`, quickReplies: [1, 2, 3].map((n) => ({ title: String(n), payload: `QTY:${n}` })).concat([{ title: "বাতিল", payload: "CANCEL" }]) };
}

const PROMPTS: Record<"name" | "phone" | "district" | "area" | "address", string> = {
  name: "আপনার নাম লিখুন।",
  phone: "আপনার মোবাইল নম্বর দিন (১১ ডিজিট, যেমন 01712345678)।",
  district: "কোন জেলায় ডেলিভারি নেবেন? (যেমন: ঢাকা)",
  area: "আপনার থানা বা উপজেলার নাম লিখুন।",
  address: "পুরো ঠিকানা লিখুন (বাড়ি, রাস্তা, গ্রাম বা এলাকা)।",
};

const HINTS: Record<"name" | "phone" | "district" | "area" | "address", string> = {
  name: "নামটা বুঝতে পারিনি। আপনার পুরো নাম লিখুন।",
  phone: "মোবাইল নম্বরটা ঠিক মনে হচ্ছে না। ১১ ডিজিটের নম্বর দিন, যেমন 01712345678।",
  district: "জেলার নাম বুঝতে পারিনি। শুধু জেলার নাম লিখুন, যেমন ঢাকা, চট্টগ্রাম, সিলেট।",
  area: "থানা বা উপজেলার নাম লিখুন (কমপক্ষে ২ অক্ষর)।",
  address: "ঠিকানাটা একটু বিস্তারিত লিখুন (বাড়ি, রাস্তা, গ্রাম বা এলাকা)।",
};

export function orderTotals(d: Draft): { subtotal: number; fee: number; total: number } {
  const subtotal = d.unitPrice * d.qty;
  const fee = d.district ? computeShipping(d.district).fee : 0;
  return { subtotal, fee, total: subtotal + fee };
}

export function optionsLabel(d: Draft): string {
  return d.chosen.length ? ` (${d.chosen.map((c) => `${c.name}: ${c.value}`).join(", ")})` : "";
}

export function summaryReply(d: Draft): BotReply {
  const { subtotal, fee, total } = orderTotals(d);
  return {
    text: [
      "অর্ডারের সারসংক্ষেপ:",
      `পণ্য: ${d.productName}${optionsLabel(d)}`,
      `সংখ্যা: ${d.qty}`,
      `পণ্যের দাম: ${taka(subtotal)}`,
      `ডেলিভারি চার্জ: ${taka(fee)}`,
      `মোট: ${taka(total)} (ক্যাশ অন ডেলিভারি)`,
      "",
      `নাম: ${d.name}`,
      `মোবাইল: ${d.phone}`,
      `ঠিকানা: ${d.address}, ${d.area}, ${d.district}`,
      "",
      "সব ঠিক থাকলে \"হ্যাঁ\" লিখুন, বাতিল করতে \"বাতিল\" লিখুন।",
    ].join("\n"),
    quickReplies: [{ title: "হ্যাঁ, অর্ডার করুন", payload: "CONFIRM" }, cancelOnly],
  };
}

/* ------------------------------------------------------------------ starting */

/**
 * Begin an order for a product read from the database a moment ago. `idemKey` must be unique to this order attempt
 * (16 to 64 letters, digits, - or _); it is saved in the state, so a repeated "yes" returns the same order instead of making a second.
 */
export function startOrder(product: ProductFacts, idemKey: string): FlowResult {
  if (!product.inStock) {
    return { state: { ...IDLE }, replies: [{ text: `দুঃখিত, ${product.name} এখন স্টকে নেই। অন্য পণ্য দেখতে পণ্যের নাম, কোড বা লিংক পাঠান।` }] };
  }
  const draft: Draft = { productId: product.id, productName: product.name, slug: product.slug, unitPrice: product.price, groups: product.groups, chosen: [], qty: 1 };
  const intro = `${product.name}\nদাম ${taka(product.price)}\n\n`;
  if (product.groups.length > 0) return { state: { step: "choose_option", draft, groupIndex: 0, idemKey, bad: 0 }, replies: [optionPrompt(product.groups[0], intro)] };
  return { state: { step: "quantity", draft, idemKey, bad: 0 }, replies: [quantityPrompt(intro)] };
}

/** Several products matched the search: let the person pick one. */
export function offerCandidates(candidates: { id: string; name: string; price: number }[], then: "info" | "order" = "order"): FlowResult {
  const list = candidates.slice(0, 4);
  return {
    state: { step: "choose_product", candidates: list, then, bad: 0 },
    replies: [
      {
        text: `${then === "info" ? "কোনটির কথা বলছেন" : "কোনটি নিতে চান"}? নম্বর লিখুন:\n${list.map((c, i) => `${i + 1}. ${c.name} (${taka(c.price)})`).join("\n")}`,
        quickReplies: [...list.map((c, i) => ({ title: String(i + 1), payload: `PROD:${c.id}` })), cancelOnly],
      },
    ],
  };
}

/* ------------------------------------------------------------------ continuing */

const stay = (state: FlowState, reply: BotReply): FlowResult => {
  const bad = (state.bad ?? 0) + 1;
  if (bad >= MAX_BAD) return { state: { ...IDLE }, replies: [STUCK_REPLY], action: { type: "handoff", reason: "bot_stuck" } };
  return { state: { ...state, bad }, replies: [reply] };
};

const next = (state: FlowState, reply: BotReply): FlowResult => ({ state: { ...state, bad: 0 }, replies: [reply] });

/** The person's answer, applied to the saved state. Call only when state.step is not "idle". */
export function continueOrder(state: FlowState, input: FlowInput): FlowResult {
  const text = input.text;
  const payload = input.payload ?? "";

  if (payload === "CANCEL" || wantsCancel(text)) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
  if (payload === "HUMAN" || wantsHuman(text)) return { state: { ...IDLE }, replies: [HANDOFF_REPLY], action: { type: "handoff", reason: "human_requested" } };

  const draft = state.draft;
  switch (state.step) {
    case "choose_product": {
      const list = state.candidates ?? [];
      const fromPayload = /^PROD:(.+)$/.exec(payload)?.[1];
      const picked = fromPayload ? list.find((c) => c.id === fromPayload) : list[parseChoice(text, list.map((c) => c.name)) ?? -1];
      const then = state.then ?? "order";
      if (picked) return { state: { ...IDLE }, replies: [], action: { type: "load_product", productId: picked.id, then } };
      return stay(state, offerCandidates(list, then).replies[0]);
    }

    case "choose_option": {
      if (!draft) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
      const index = state.groupIndex ?? 0;
      const group = draft.groups[index];
      if (!group) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
      const fromPayload = /^OPT:(\d+)$/.exec(payload)?.[1];
      let option = fromPayload ? group.options.find((o) => String(o.id) === fromPayload) : undefined;
      if (!option) {
        const i = parseChoice(text, group.options.map((o) => o.value));
        if (i !== null) option = group.options[i];
      }
      if (!option) return stay(state, optionPrompt(group, "এই বিকল্পটি বুঝতে পারিনি। "));
      const chosen = [...draft.chosen, { name: group.name, value: option.value, id: option.id }];
      const nextDraft = { ...draft, chosen };
      const following = draft.groups[index + 1];
      if (following) return next({ ...state, draft: nextDraft, groupIndex: index + 1 }, optionPrompt(following));
      return next({ ...state, step: "quantity", draft: nextDraft, groupIndex: undefined }, quantityPrompt());
    }

    case "quantity": {
      if (!draft) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
      const fromPayload = /^QTY:(\d{1,3})$/.exec(payload)?.[1];
      const qty = fromPayload ? Number(fromPayload) : parseQuantity(text);
      if (qty === null || qty < 1) return stay(state, quantityPrompt("সংখ্যাটা বুঝতে পারিনি। "));
      if (qty > MAX_QTY) return stay(state, quantityPrompt(`একবারে সর্বোচ্চ ${MAX_QTY}টি অর্ডার করা যায়। `));
      return next({ ...state, step: "name", draft: { ...draft, qty } }, { text: PROMPTS.name, quickReplies: [cancelOnly] });
    }

    case "name": {
      if (!draft) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
      const name = cleanName(text);
      if (!name) return stay(state, { text: HINTS.name });
      return next({ ...state, step: "phone", draft: { ...draft, name } }, { text: PROMPTS.phone });
    }

    case "phone": {
      if (!draft) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
      const phone = findPhone(text);
      if (!phone) return stay(state, { text: HINTS.phone });
      return next({ ...state, step: "district", draft: { ...draft, phone } }, { text: PROMPTS.district });
    }

    case "district": {
      if (!draft) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
      const district = detectDistrict(text);
      if (!district) return stay(state, { text: HINTS.district });
      return next({ ...state, step: "area", draft: { ...draft, district: district.name, division: district.division } }, { text: PROMPTS.area });
    }

    case "area": {
      if (!draft) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
      const area = cleanLine(text, 2, 60);
      if (!area) return stay(state, { text: HINTS.area });
      return next({ ...state, step: "address", draft: { ...draft, area } }, { text: PROMPTS.address });
    }

    case "address": {
      if (!draft) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
      const address = cleanLine(text, 5, 250);
      if (!address) return stay(state, { text: HINTS.address });
      const done: Draft = { ...draft, address };
      return next({ ...state, step: "confirm", draft: done }, summaryReply(done));
    }

    case "confirm": {
      if (!draft) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
      if (payload === "CONFIRM" || isYes(text)) return { state: { ...state, bad: 0 }, replies: [], action: { type: "place_order" } };
      if (isNo(text)) return { state: { ...IDLE }, replies: [CANCELLED_REPLY], action: { type: "cancelled" } };
      return stay(state, summaryReply(draft));
    }

    default:
      return { state: { ...IDLE }, replies: [] };
  }
}

/** The body the order API expects (see src/app/api/orders/route.ts), built from a finished draft. */
export function orderBody(d: Draft, idemKey: string): Record<string, unknown> {
  return {
    idempotencyKey: idemKey,
    customer: { name: d.name, phone: d.phone, email: "", district: d.district, area: d.area, address: d.address, notes: "Placed through the Messenger bot." },
    items: [{ productId: d.productId, variantIds: d.chosen.map((c) => c.id), quantity: d.qty }],
    expectedTotal: orderTotals(d).total,
  };
}
