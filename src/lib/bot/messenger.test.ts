import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { submitOrder, type ServiceResponse } from "../order-service";
import { HANDOFF_REPLY, STUCK_REPLY } from "./flow";
import { STATE_TTL_MS, deliveryReply, handleEcho, handleMessenger, productReply, type MessengerDeps } from "./messenger";
import { NOW, PANJABI, POLO, SITE, SOLD_OUT, MemoryStore, outbox, settings, templateAi, type Outbox } from "./test-helpers";
import type { MessengerEvent, SendResult } from "./types";

let store: MemoryStore;
let out: Outbox;
let placed: Record<string, unknown>[];
let sendResult: SendResult;
let orderResult: ServiceResponse | null;
let counter = 0;

const msg = (text: string, over: Partial<MessengerEvent> = {}): MessengerEvent => ({ source: "messenger", key: `m:${++counter}`, psid: "U1", text, payload: null, attachment: false, at: NOW - 5_000, ...over });
const tap = (payload: string, text = "") => msg(text, { payload });

function deps(over: Partial<MessengerDeps> = {}): MessengerDeps {
  return {
    store,
    settings: settings(),
    siteUrl: SITE,
    now: () => NOW,
    ai: templateAi,
    send: async (psid, reply) => {
      out.messages.push({ psid, text: reply.text, quickReplies: reply.quickReplies?.map((q) => q.payload) });
      return sendResult.ok ? { ok: true, id: `m_out_${++counter}` } : sendResult;
    },
    beforeSend: async () => {},
    alert: async (t) => {
      out.alerts.push(t);
    },
    placeOrder: async (body) => {
      placed.push(body);
      return orderResult ?? submitOrder({ body, customerId: null }, { createOrder: async () => ({ data: { id: "o1", order_no: "MSB-1001", subtotal: 549, shipping_fee: 60, total: 609 }, error: null }) });
    },
    attempts: 1,
    nonce: () => "n0nce1",
    ...over,
  };
}

/** Send several messages in order and return the last reply text. */
async function chat(...texts: string[]): Promise<string> {
  for (const t of texts) await handleMessenger(msg(t), deps());
  return out.messages.at(-1)?.text ?? "";
}
const conv = () => [...store.conversations.values()][0];

beforeEach(() => {
  store = new MemoryStore();
  out = outbox();
  placed = [];
  sendResult = { ok: true, id: `m_out_${++counter}` };
  orderResult = null;
});

describe("greeting and questions", () => {
  it("a greeting gets the welcome menu once; a second greeting soon after gets a short answer", async () => {
    const first = await chat("Hi");
    assert.ok(first.includes("স্বাগতম") && out.messages[0].quickReplies?.join() === "PRICE,ORDER,HUMAN");
    assert.ok(conv().welcomedAt !== null);
    const second = await chat("hello");
    assert.ok(!second.includes("স্বাগতম") && second.includes("জি, বলুন"));
  });

  it("a product code gets the database price, stock, a link and an order button", async () => {
    const reply = await chat("MS-4821 এর দাম কত?");
    for (const part of ["Men's Cotton Polo Shirt", "দাম: ৳549", "স্টকে আছে", `${SITE}/product/${POLO.slug}?utm_source=messenger`]) assert.ok(reply.includes(part), part);
    assert.equal(out.messages[0].quickReplies?.[0], `ORDER:${POLO.id}`);
    assert.equal(conv().lastProductId, POLO.id);
    assert.equal(store.messages.filter((m) => m.direction === "out").length, 1);
  });

  it("a link to the shop works; options in stock are listed; a sold-out product says so with no order button", async () => {
    assert.ok((await chat(`${SITE}/product/panjabi-1 stock আছে?`)).includes("Size: M, L"));
    out = outbox();
    await chat("BE-200 price?");
    assert.ok(out.messages[0].text.includes("এখন স্টকে নেই") && !out.messages[0].quickReplies?.some((p) => p?.startsWith("ORDER:")));
  });

  it("'দাম কত?' with no product uses the product talked about last, and asks which when there is none", async () => {
    assert.ok((await chat("দাম কত?")).includes("কোন পণ্যটির কথা"));
    await chat("MS-4821");
    assert.ok((await chat("দাম কত?")).includes("দাম: ৳549"));
  });

  it("a name that fits several products offers a choice, and the pick shows price (not an order)", async () => {
    store.products.set("9e8d7c6b-5a49-4382-9172-615243342211", { ...POLO, id: "9e8d7c6b-5a49-4382-9172-615243342211", name: "Women's Cotton Polo Shirt", slug: "womens-polo", code: "MS-5000", price: 599 });
    const list = await chat("polo shirt দাম কত");
    assert.ok(list.includes("1. Men's Cotton Polo Shirt (৳549)") && list.includes("2. Women's Cotton Polo Shirt (৳599)"));
    const picked = await chat("2");
    assert.ok(picked.includes("দাম: ৳599"));
    assert.equal(conv().state.step, "idle");
  });

  it("an unknown code or link says it was not found; the delivery charge comes from the shipping config", async () => {
    assert.ok((await chat("ZZ-9999 আছে?")).includes("খুঁজে পাইনি"));
    assert.ok((await chat("ডেলিভারি চার্জ কত?")).includes(deliveryReply().text.split("।")[0]));
    assert.ok(deliveryReply().text.includes("৳60") && deliveryReply().text.includes("৳120"));
  });

  it("a picture alone asks for a name, code or link; spam gets no reply", async () => {
    await handleMessenger(msg("", { attachment: true }), deps());
    assert.ok(out.messages[0].text.includes("ছবি দেখে"));
    out = outbox();
    const r = await handleMessenger(msg("win money https://spam.xyz/now"), deps());
    assert.equal(out.messages.length, 0);
    assert.equal(r.status, "ignored");
  });

  it("a message nobody understands is asked again once, then handed to a person", async () => {
    await chat("blah blah qq");
    assert.ok(out.messages[0].text.includes("ঠিক বুঝতে পারিনি"));
    assert.equal(conv().handoff, false);
    await chat("zzz xxx yy");
    assert.equal(out.messages[1].text, STUCK_REPLY.text);
    assert.deepEqual([conv().handoff, conv().handoffReason, conv().needsAttention], [true, "bot_stuck", true]);
    assert.equal(out.alerts.length, 1);
  });
});

describe("understanding what people really type (from a real chat)", () => {
  const KETTLE = { id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", name: "Bajaj Electric Kettle 2-Liter", slug: "bajaj-electric-kettle-2-liter-3913", code: "3913", price: 939, inStock: true, groups: [] };
  beforeEach(() => {
    store.products.set(KETTLE.id, KETTLE);
  });

  it("a long name with extra words and a question still finds the closest product", async () => {
    const text = await chat("Electric Kettle 2-Liter Black Stainless Steel Cordless\nএটার দাম কত এবং কি কি variant আছে");
    assert.ok(text.includes("Bajaj Electric Kettle 2-Liter"), text);
    assert.equal(conv().handoff, false);
  });

  it("a code of digits only ('3913 কোড') finds the product", async () => {
    assert.ok((await chat("৩৯১৩ কোড")).includes("Bajaj Electric Kettle 2-Liter"));
  });

  it("a Bengali product kind finds the English-named product, whichever way the keyboard writes য়", async () => {
    const single = "কেটলি পাওয়া যাবে কি?".normalize("NFC").replace(/\u09AF\u09BC/g, "\u09DF");
    assert.ok(/\u09DF/.test(single));
    assert.ok((await chat(single)).includes("Bajaj Electric Kettle 2-Liter"));
    assert.ok((await chat("কি কি গেঞ্জি পাওয়া যাবে".replace(/\u09AF\u09BC/g, "\u09DF"))).includes("Men's Cotton Polo Shirt"));
    assert.equal(conv().handoff, false, "this is a stock question, not a message nobody understands");
  });

  it("a stock question with the single-character য় about something the shop does not have is answered, not left as 'not understood'", async () => {
    const text = await chat("কি কি জুতা পাওয়া যাবে".replace(/\u09AF\u09BC/g, "\u09DF"));
    assert.ok(text.includes("খুঁজে পাইনি"), text);
    assert.equal(conv().handoff, false);
  });

  it("asking about another kind of product is not answered with the product talked about before, and is not handed to a person", async () => {
    await chat("৩৯১৩ কোড");
    const text = await chat("কি কি দরনের ব্লেন্ডার আছে");
    assert.ok(!text.includes("Bajaj"), text);
    assert.ok(text.includes("খুঁজে পাইনি"), text);
    assert.equal(conv().handoff, false);
  });

  it("'এটার দাম কত' with no name still means the product talked about before", async () => {
    await chat("৩৯১৩ কোড");
    assert.ok((await chat("এটার দাম কত")).includes("Bajaj Electric Kettle 2-Liter"));
  });
});

describe("ordering", () => {
  it("a whole order from the first message to the order number", async () => {
    await chat("MS-4821 অর্ডার করতে চাই");
    assert.equal(conv().state.step, "quantity");
    await chat("2", "রহিম উদ্দিন", "01712345678", "ঢাকা", "মিরপুর", "বাসা ১২, রোড ৩, সেকশন ১০");
    assert.equal(conv().state.step, "confirm");
    assert.ok(out.messages.at(-1)!.text.includes("মোট: ৳1158"));
    const done = await chat("হ্যাঁ");
    assert.ok(done.includes("অর্ডার নম্বর: MSB-1001") && done.includes("মোট: ৳609") && done.includes(`${SITE}/track`), done);
    assert.equal(conv().state.step, "idle");
    assert.equal(placed.length, 1);
    const body = placed[0] as { idempotencyKey: string; expectedTotal: number; items: { quantity: number; productId: string }[] };
    assert.deepEqual([body.expectedTotal, body.items[0].quantity, body.items[0].productId], [1158, 2, POLO.id]);
    assert.match(body.idempotencyKey, /^[A-Za-z0-9_-]{16,64}$/);
  });

  it("the order button after a price answer starts the same flow, and options are asked first", async () => {
    await chat(`${SITE}/product/panjabi-1`);
    await handleMessenger(tap(`ORDER:${PANJABI.id}`, "অর্ডার করতে চাই"), deps());
    assert.equal(conv().state.step, "choose_option");
    await chat("L");
    assert.equal(conv().state.step, "quantity");
    assert.deepEqual(conv().state.draft?.chosen, [{ name: "Size", value: "L", id: 32 }]);
  });

  it("asking to order something sold out places nothing", async () => {
    const reply = await chat("BE-200 order করতে চাই");
    assert.ok(reply.includes("স্টকে নেই"));
    assert.equal(conv().state.step, "idle");
  });

  it("a repeated 'yes' sends the same order key, so the shop makes one order", async () => {
    await chat("MS-4821 অর্ডার", "1", "রহিম", "01712345678", "ঢাকা", "মিরপুর", "বাসা ১২, রোড ৩");
    const events = [msg("হ্যাঁ"), msg("হ্যাঁ")];
    orderResult = { status: 201, body: { ok: true, orderNo: "MSB-1001", total: 609 } };
    await handleMessenger(events[0], deps());
    // The first attempt's reply is lost before the state is saved: simulate by putting the confirm step back.
    store.conversations.get(conv().id)!.state = { ...(placed.length ? { ...conv().state } : conv().state), step: "confirm", draft: { productId: POLO.id, productName: POLO.name, slug: POLO.slug, unitPrice: 549, groups: [], chosen: [], qty: 1, name: "রহিম", phone: "01712345678", district: "Dhaka", area: "মিরপুর", address: "বাসা ১২, রোড ৩" }, idemKey: placed[0].idempotencyKey as string };
    await handleMessenger(events[1], deps());
    assert.equal(placed.length, 2);
    assert.equal(placed[0].idempotencyKey, placed[1].idempotencyKey);
  });

  it("when the price changed, or the product went out of stock, nothing is ordered and the customer is told", async () => {
    for (const [code, text] of [["price_changed", "দাম বদলে গেছে"], ["out_of_stock", "এখন পাওয়া যাচ্ছে না"], ["rate_limited", "অনেকগুলো অর্ডার"]] as const) {
      store = new MemoryStore();
      out = outbox();
      orderResult = { status: 409, body: { ok: false, error: { code, message: "x" } } };
      await chat("MS-4821 অর্ডার", "1", "রহিম", "01712345678", "ঢাকা", "মিরপুর", "বাসা ১২, রোড ৩", "হ্যাঁ");
      assert.ok(out.messages.at(-1)!.text.includes(text), `${code}: ${out.messages.at(-1)!.text}`);
      assert.equal(conv().state.step, "idle");
      assert.equal(conv().handoff, false);
    }
  });

  it("an order the system refuses for another reason goes to a person with everything the customer typed", async () => {
    orderResult = { status: 500, body: { ok: false, error: { code: "server_error", message: "x" } } };
    await chat("MS-4821 অর্ডার", "2", "রহিম উদ্দিন", "01712345678", "ঢাকা", "মিরপুর", "বাসা ১২, রোড ৩", "হ্যাঁ");
    assert.equal(out.messages.at(-1)!.text, HANDOFF_REPLY.text);
    assert.deepEqual([conv().handoff, conv().handoffReason], [true, "order_problem"]);
    for (const part of ["server_error", "রহিম উদ্দিন", "01712345678", "মিরপুর", "x 2"]) assert.ok(out.alerts[0].includes(part), part);
  });

  it("a saved order flow older than six hours is forgotten", async () => {
    await chat("MS-4821 অর্ডার");
    assert.equal(conv().state.step, "quantity");
    store.now = NOW;
    conv().stateUpdatedAt = NOW - STATE_TTL_MS - 1;
    const reply = await chat("রহিম");
    assert.ok(!reply.includes("আপনার মোবাইল নম্বর") && conv().state.step === "idle");
  });
});

describe("handing over to a person", () => {
  it("asking for a person, or a complaint, stops the bot for that person and alerts the team once", async () => {
    await chat("মানুষের সাথে কথা বলতে চাই");
    assert.equal(out.messages[0].text, HANDOFF_REPLY.text);
    assert.deepEqual([conv().handoff, conv().handoffReason, conv().needsAttention], [true, "human_requested", true]);
    assert.equal(out.alerts.length, 1);
    const r = await handleMessenger(msg("MS-4821 দাম কত"), deps());
    assert.equal(r.status, "ignored");
    assert.equal(out.messages.length, 1, "the bot is silent now");
    assert.equal(out.alerts.length, 1);
    assert.equal(store.messages.filter((m) => m.direction === "in").length, 2, "but what the customer writes is still saved");

    store = new MemoryStore();
    out = outbox();
    await chat("আমি পণ্য পাইনি, প্রতারণা করেছেন");
    assert.equal(conv().handoffReason, "complaint");
  });

  it("an echo right after the bot's own message is taken to be the bot's (in case Meta drops our mark)", async () => {
    await chat("Hi");
    const echo = { source: "echo" as const, key: "e:0", psid: "U1", byBot: false, at: NOW };
    const r = await handleEcho(echo, { store, now: () => NOW + 5_000 });
    assert.equal(r.status, "ignored");
    assert.equal(conv().handoff, false);
    assert.equal((await handleEcho({ ...echo, key: "e:00" }, { store, now: () => NOW + 120_000 })).status, "done", "two minutes later it is a person");
  });

  it("a person typing in the Page inbox makes the bot step back, with no alert", async () => {
    await chat("Hi");
    store.messages.forEach((m) => (m.at = NOW - 3_600_000)); // the bot's message was long ago
    const echo = { source: "echo" as const, key: "e:1", psid: "U1", byBot: false, at: NOW };
    assert.equal((await handleEcho(echo, { store, now: () => NOW })).status, "done");
    assert.deepEqual([conv().handoff, conv().handoffReason, conv().needsAttention], [true, "human_replied", false]);
    assert.equal((await handleEcho(echo, { store, now: () => NOW })).status, "ignored");
    assert.equal((await handleEcho({ ...echo, psid: "nobody" }, { store, now: () => NOW })).status, "ignored");
    assert.equal((await handleEcho({ ...echo, byBot: true }, { store, now: () => NOW })).status, "ignored");
    assert.equal(out.alerts.length, 0);
  });
});

describe("when the bot must not answer", () => {
  it("switched off: the message is kept and flagged for the team, nothing is sent", async () => {
    const r = await handleMessenger(msg("MS-4821 দাম কত"), deps({ settings: settings({ enabled: false }) }));
    assert.equal(r.status, "ignored");
    assert.equal(out.messages.length, 0);
    assert.equal(conv().needsAttention, true);
    assert.equal(store.messages.length, 1);
    await handleMessenger(msg("hi"), deps({ settings: settings({ messenger: false }) }));
    assert.equal(out.messages.length, 0);
  });

  it("a message older than about 23 hours cannot be answered (Meta's window)", async () => {
    const r = await handleMessenger(msg("hi", { at: NOW - 23.6 * 3_600_000 }), deps());
    assert.equal(r.status, "ignored");
    assert.equal(out.messages.length, 0);
    assert.equal(conv().needsAttention, true);
    await handleMessenger(msg("hi", { at: NOW - 22 * 3_600_000 }), deps());
    assert.equal(out.messages.length, 1);
  });

  it("the hourly limit per person stops a loop", async () => {
    const d = () => deps({ settings: settings({ messagesPerHour: 2 }) });
    for (let i = 0; i < 4; i++) await handleMessenger(msg("MS-4821 দাম"), d());
    assert.equal(out.messages.length, 2);
    assert.equal(conv().needsAttention, true);
  });

  it("the same message delivered twice is answered once", async () => {
    const e = msg("MS-4821 দাম");
    await handleMessenger(e, deps());
    const again = await handleMessenger(e, deps());
    assert.equal(again.status, "ignored");
    assert.equal(out.messages.length, 1);
  });
});

describe("races and failures", () => {
  it("two messages at the same moment: the one that loses the race sends nothing and tries again", async () => {
    await chat("Hi");
    const real = store.updateConversation.bind(store);
    let first = true;
    store.updateConversation = async (id, version, patch) => {
      if (first) {
        first = false;
        return null;
      }
      return real(id, version, patch);
    };
    const before = out.messages.length;
    const r = await handleMessenger(msg("MS-4821"), deps());
    assert.deepEqual(r, { status: "retry", note: "another message from this person is being handled", retryAfterMs: 3_000 });
    assert.equal(out.messages.length, before);
    const retried = await handleMessenger(msg("MS-4821", { key: `m:${counter}` }), deps({ attempts: 2 }));
    assert.equal(retried.status, "done");
  });

  it("a reply that cannot be sent flags the conversation; a reply that may have gone out is 'uncertain'", async () => {
    sendResult = { ok: false, kind: "window_closed", message: "outside the window", retryable: false };
    const r = await handleMessenger(msg("MS-4821"), deps());
    assert.deepEqual([r.status, conv().needsAttention], ["failed", true]);
    sendResult = { ok: false, kind: "uncertain", message: "no answer", retryable: false };
    const u = await handleMessenger(msg("MS-4821"), deps());
    assert.equal(u.status, "uncertain");
  });

  it("productReply never prints a price that is not the product's", () => {
    assert.ok(productReply({ ...SOLD_OUT, price: 1050 }, SITE).text.includes("৳1050"));
  });
});
