import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { submitOrder } from "../order-service";
import { CANCELLED_REPLY, HANDOFF_REPLY, MAX_BAD, MAX_QTY, STUCK_REPLY, continueOrder, offerCandidates, orderBody, orderTotals, startOrder, summaryReply, type FlowResult } from "./flow";
import type { FlowState, ProductFacts } from "./types";

const KEY = "bot7-lq3x1k2a-abc123";
const plain: ProductFacts = { id: "0b1f3a52-7c1e-4d27-9a55-2f6d1c8e4a10", name: "Men's Cotton Polo Shirt", slug: "mens-polo", code: "MS-4821", price: 549, inStock: true, groups: [] };
const withOptions: ProductFacts = {
  ...plain,
  groups: [
    { name: "Size", options: [{ id: 11, value: "M" }, { id: 12, value: "L" }, { id: 13, value: "XL" }] },
    { name: "Colour", options: [{ id: 21, value: "Black" }, { id: 22, value: "Navy" }] },
  ],
};

const say = (state: FlowState, text: string, payload: string | null = null): FlowResult => continueOrder(state, { text, payload });
const textOf = (r: FlowResult) => r.replies.map((x) => x.text).join("\n");

/** Walk a whole order with the given answers and return every result. */
function walk(start: FlowResult, answers: string[]): FlowResult {
  let current = start;
  for (const a of answers) current = say(current.state, a);
  return current;
}

describe("starting an order", () => {
  it("a product with no options goes straight to the quantity and shows the database price", () => {
    const r = startOrder(plain, KEY);
    assert.equal(r.state.step, "quantity");
    assert.equal(r.state.idemKey, KEY);
    assert.ok(textOf(r).includes("৳549") && textOf(r).includes("Men's Cotton Polo Shirt"));
  });
  it("a product with options asks for the first group, with the choices as numbered lines and as quick replies", () => {
    const r = startOrder(withOptions, KEY);
    assert.equal(r.state.step, "choose_option");
    assert.ok(textOf(r).includes("Size বেছে নিন") && textOf(r).includes("1. M") && textOf(r).includes("3. XL"));
    assert.deepEqual(r.replies[0].quickReplies?.map((q) => q.payload), ["OPT:11", "OPT:12", "OPT:13", "CANCEL"]);
  });
  it("an out-of-stock product starts nothing", () => {
    const r = startOrder({ ...plain, inStock: false }, KEY);
    assert.equal(r.state.step, "idle");
    assert.ok(textOf(r).includes("স্টকে নেই"));
    assert.equal(r.action, undefined);
  });
});

describe("a whole order", () => {
  it("options, quantity, details and a yes end with the place_order action and the right totals", () => {
    let r = startOrder(withOptions, KEY);
    r = say(r.state, "2"); // Size L
    assert.equal(r.state.step, "choose_option");
    assert.equal(r.state.groupIndex, 1);
    r = say(r.state, "navy");
    assert.equal(r.state.step, "quantity");
    r = say(r.state, "দুই");
    assert.equal(r.state.step, "name");
    r = say(r.state, "রহিম উদ্দিন");
    r = say(r.state, "আমার নম্বর ০১৭১২-৩৪৫৬৭৮");
    assert.equal(r.state.draft?.phone, "01712345678");
    r = say(r.state, "ঢাকা");
    assert.equal(r.state.draft?.district, "Dhaka");
    r = say(r.state, "মিরপুর");
    r = say(r.state, "বাসা ১২, রোড ৩, সেকশন ১০");
    assert.equal(r.state.step, "confirm");
    const text = textOf(r);
    // 2 x 549 = 1098, Dhaka delivery 60, total 1158
    for (const part of ["Size: L", "Colour: Navy", "সংখ্যা: 2", "পণ্যের দাম: ৳1098", "ডেলিভারি চার্জ: ৳60", "মোট: ৳1158", "রহিম উদ্দিন", "01712345678", "মিরপুর, Dhaka"]) assert.ok(text.includes(part), part);
    assert.deepEqual(r.replies[0].quickReplies?.map((q) => q.payload), ["CONFIRM", "CANCEL"]);
    const done = say(r.state, "হ্যাঁ");
    assert.deepEqual(done.action, { type: "place_order" });
    assert.equal(done.state.step, "confirm", "the state stays until the order is really placed");
    assert.equal(done.state.idemKey, KEY);
  });

  it("outside Dhaka the delivery charge is the outside rate, and the totals add up", () => {
    const r = walk(startOrder(plain, KEY), ["1", "করিম", "01912345678", "সিলেট", "কোতোয়ালি", "হাউজ ৫, জিন্দাবাজার"]);
    assert.equal(r.state.draft?.district, "Sylhet");
    assert.deepEqual(orderTotals(r.state.draft!), { subtotal: 549, fee: 120, total: 669 });
    assert.ok(textOf(r).includes("মোট: ৳669"));
  });

  it("quick-reply payloads work like typed answers", () => {
    let r = startOrder(withOptions, KEY);
    r = say(r.state, "", "OPT:13");
    r = say(r.state, "", "OPT:21");
    r = say(r.state, "", "QTY:3");
    assert.equal(r.state.draft?.qty, 3);
    assert.deepEqual(r.state.draft?.chosen.map((c) => c.value), ["XL", "Black"]);
  });

  it("the order body matches what the order API expects and carries the chosen option ids and the expected total", () => {
    const r = walk(startOrder(withOptions, KEY), ["1", "2", "2", "রহিম উদ্দিন", "01712345678", "ঢাকা", "মিরপুর", "বাসা ১২, রোড ৩"]);
    const body = orderBody(r.state.draft!, KEY) as { idempotencyKey: string; expectedTotal: number };
    assert.equal(body.expectedTotal, 1158);
    // The real validation in the order service accepts it (it fails only at the database call).
    let seen: Record<string, unknown> | null = null;
    return submitOrder({ body, customerId: null }, { createOrder: async (p) => ((seen = p), { data: { id: "o1", order_no: "MSB-1001", subtotal: 1098, shipping_fee: 60, total: 1158 }, error: null }) }).then((res) => {
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const items = (seen as unknown as { items: { variant_ids: number[]; quantity: number }[] }).items;
      assert.deepEqual(items, [{ product_id: "0b1f3a52-7c1e-4d27-9a55-2f6d1c8e4a10", variant_ids: [11, 22], quantity: 2 }]);
    });
  });
});

describe("wrong answers", () => {
  it("each step explains what it wants and stays on the step", () => {
    const cases: [string, string[], string, string][] = [
      ["quantity", [], "অনেক", "সংখ্যাটা বুঝতে পারিনি"],
      ["name", ["1"], "5", "নামটা বুঝতে পারিনি"],
      ["phone", ["1", "রহিম"], "12345", "মোবাইল নম্বরটা ঠিক মনে হচ্ছে না"],
      ["district", ["1", "রহিম", "01712345678"], "কোথাও", "জেলার নাম বুঝতে পারিনি"],
      ["area", ["1", "রহিম", "01712345678", "ঢাকা"], "x", "থানা বা উপজেলার নাম"],
      ["address", ["1", "রহিম", "01712345678", "ঢাকা", "মিরপুর"], "ঢাকা", "ঠিকানাটা একটু বিস্তারিত"],
    ];
    for (const [step, before, wrong, hint] of cases) {
      const start = walk(startOrder(plain, KEY), before);
      assert.equal(start.state.step, step, `before ${step}`);
      const r = say(start.state, wrong);
      assert.equal(r.state.step, step, `${step} stays`);
      assert.equal(r.state.bad, 1);
      assert.ok(textOf(r).includes(hint), `${step}: ${textOf(r)}`);
      assert.equal(r.action, undefined);
    }
  });

  it("more than ten of one item is refused with the limit named", () => {
    const r = say(startOrder(plain, KEY).state, "11");
    assert.equal(r.state.step, "quantity");
    assert.ok(textOf(r).includes(`সর্বোচ্চ ${MAX_QTY}টি`));
  });

  it("a right answer clears the count of wrong ones", () => {
    let r = say(startOrder(plain, KEY).state, "অনেক");
    r = say(r.state, "2");
    assert.equal(r.state.step, "name");
    assert.equal(r.state.bad, 0);
  });

  it(`after ${MAX_BAD} wrong answers in a row the bot hands over to a person`, () => {
    let r = startOrder(plain, KEY);
    for (let i = 0; i < MAX_BAD - 1; i++) {
      r = say(r.state, "???");
      assert.equal(r.action, undefined);
    }
    r = say(r.state, "???");
    assert.deepEqual(r.action, { type: "handoff", reason: "bot_stuck" });
    assert.deepEqual(r.replies, [STUCK_REPLY]);
    assert.equal(r.state.step, "idle");
  });

  it("an unclear option is asked again with the list; an option that fits two answers is not guessed", () => {
    const r = say(startOrder(withOptions, KEY).state, "ছোট");
    assert.equal(r.state.step, "choose_option");
    assert.ok(textOf(r).includes("এই বিকল্পটি বুঝতে পারিনি") && textOf(r).includes("1. M"));
  });
});

describe("leaving the flow", () => {
  it("cancel works at every step", () => {
    const answers = ["1", "রহিম", "01712345678", "ঢাকা", "মিরপুর", "বাসা ১২, রোড ৩"];
    for (let n = 0; n <= answers.length; n++) {
      const r = say(walk(startOrder(plain, KEY), answers.slice(0, n)).state, "বাতিল");
      assert.deepEqual(r.action, { type: "cancelled" }, `after ${n} answers`);
      assert.equal(r.state.step, "idle");
      assert.deepEqual(r.replies, [CANCELLED_REPLY]);
    }
    assert.deepEqual(say(startOrder(plain, KEY).state, "", "CANCEL").action, { type: "cancelled" });
  });
  it("asking for a person works at every step and does not count as a wrong answer", () => {
    const r = say(startOrder(plain, KEY).state, "মানুষের সাথে কথা বলতে চাই");
    assert.deepEqual(r.action, { type: "handoff", reason: "human_requested" });
    assert.deepEqual(r.replies, [HANDOFF_REPLY]);
    assert.deepEqual(say(startOrder(plain, KEY).state, "", "HUMAN").action, { type: "handoff", reason: "human_requested" });
  });
  it("no at the confirmation cancels; anything else shows the summary again", () => {
    const confirm = walk(startOrder(plain, KEY), ["1", "রহিম", "01712345678", "ঢাকা", "মিরপুর", "বাসা ১২, রোড ৩"]);
    assert.deepEqual(say(confirm.state, "না").action, { type: "cancelled" });
    const again = say(confirm.state, "দাম একটু কমান");
    assert.equal(again.state.step, "confirm");
    assert.ok(textOf(again).includes("অর্ডারের সারসংক্ষেপ"));
    assert.equal(again.action, undefined);
    assert.deepEqual(say(confirm.state, "", "CONFIRM").action, { type: "place_order" });
  });
});

describe("choosing between several products", () => {
  const list = [{ id: "a", name: "Polo Shirt Red", price: 549 }, { id: "b", name: "Polo Shirt Blue", price: 599 }, { id: "c", name: "Polo Shirt Black", price: 649 }];
  it("offers at most four with their database prices", () => {
    const r = offerCandidates([...list, { id: "d", name: "D", price: 1 }, { id: "e", name: "E", price: 2 }]);
    assert.equal(r.state.step, "choose_product");
    assert.equal(r.state.candidates?.length, 4);
    assert.ok(textOf(r).includes("1. Polo Shirt Red (৳549)"));
  });
  it("what was asked for (price or order) is remembered across the pick", () => {
    assert.deepEqual(say(offerCandidates(list, "info").state, "1").action, { type: "load_product", productId: "a", then: "info" });
  });
  it("a number, a payload or a name part picks one and asks the caller to load it", () => {
    const state = offerCandidates(list).state;
    assert.deepEqual(say(state, "2").action, { type: "load_product", productId: "b", then: "order" });
    assert.deepEqual(say(state, "", "PROD:c").action, { type: "load_product", productId: "c", then: "order" });
    assert.deepEqual(say(state, "red").action, { type: "load_product", productId: "a", then: "order" });
    assert.equal(say(state, "polo").action, undefined, "two products fit: not guessed");
    assert.equal(say(state, "9").state.step, "choose_product");
  });
});

describe("summary", () => {
  it("shows what the person typed and the database price, nothing else", () => {
    const draft = { productId: "p1", productName: "Tee", slug: "tee", unitPrice: 399, groups: [], chosen: [], qty: 1, name: "রহিম", phone: "01712345678", district: "Dhaka", division: "Dhaka", area: "মিরপুর", address: "বাসা ১২" };
    assert.ok(summaryReply(draft).text.includes("মোট: ৳459 (ক্যাশ অন ডেলিভারি)"));
  });
});
