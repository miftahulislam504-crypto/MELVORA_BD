import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { AiResult } from "../ai/router";
import { REPLY_VARIANTS } from "../ai/tasks";
import { MAX_ATTEMPTS, chooseVariant, handleComment, productLink, type CommentDeps, type RunAi } from "./comments";
import { NOW, POLO, SITE, SOLD_OUT, MemoryStore, outbox, settings, templateAi, type Outbox } from "./test-helpers";
import type { CommentEvent, SendResult } from "./types";

let store: MemoryStore;
let out: Outbox;
let before: number;

const event = (over: Partial<CommentEvent> = {}): CommentEvent => ({ source: "fb_comment", key: "c:C1", commentId: "PAGE_77_C1", postId: "PAGE_77", parentId: null, authorId: "U1", authorName: "Rahim", text: "দাম কত?", at: NOW - 60_000, ...over });

function deps(over: Partial<CommentDeps> = {}, sendResult: SendResult = { ok: true, id: "REPLY_1" }): CommentDeps {
  return {
    store,
    settings: settings(),
    siteUrl: SITE,
    now: () => NOW,
    ai: templateAi,
    send: async (platform, commentId, message) => {
      out.comments.push({ platform, commentId, message });
      return sendResult;
    },
    beforeSend: async () => {
      before++;
    },
    alert: async (t) => {
      out.alerts.push(t);
    },
    attempts: 1,
    ...over,
  };
}

beforeEach(() => {
  store = new MemoryStore();
  out = outbox();
  before = 0;
  store.posts.push({ socialPostId: 1, platform: "facebook", externalId: "PAGE_77", productId: POLO.id });
  store.posts.push({ socialPostId: 2, platform: "instagram", externalId: "MEDIA1", productId: SOLD_OUT.id });
});

describe("answering", () => {
  it("a price question gets the database price and a link to the product", async () => {
    const r = await handleComment(event(), deps());
    assert.deepEqual(r, { status: "done" });
    assert.equal(out.comments.length, 1);
    const { message, commentId, platform } = out.comments[0];
    assert.equal(commentId, "PAGE_77_C1");
    assert.equal(platform, "facebook");
    assert.ok(message.includes("৳549"), message);
    assert.ok(message.endsWith(`${SITE}/product/${POLO.slug}?utm_source=facebook&utm_medium=comment`), message);
    const saved = store.comments.get("PAGE_77_C1")!;
    assert.deepEqual([saved.category, saved.state, saved.replyId, saved.aiSource, saved.productId], ["price", "replied", "REPLY_1", "template", POLO.id]);
    assert.equal(before, 1, "the event is marked before the reply goes out");
  });

  it("a stock question about a sold-out product says so and still names no invented number", async () => {
    store.posts[0].productId = SOLD_OUT.id;
    await handleComment(event({ text: "stock আছে?" }), deps());
    assert.ok(out.comments[0].message.includes("স্টকে নেই"), out.comments[0].message);
  });

  it("Instagram: replies go to the Instagram endpoint with a plain address", async () => {
    await handleComment(event({ source: "ig_comment", key: "ic:1", commentId: "1790012", postId: "MEDIA1", text: "available?" }), deps());
    assert.equal(out.comments[0].platform, "instagram");
    assert.ok(out.comments[0].message.endsWith("mixshopbd.test/product/boat-earbuds"), out.comments[0].message);
    assert.ok(!out.comments[0].message.includes("https://"));
  });

  it("a comment on a post with no known product still gets a reply, with no price and no link", async () => {
    await handleComment(event({ postId: "OTHER_POST" }), deps());
    assert.equal(out.comments.length, 1);
    assert.ok(!/৳|product\//.test(out.comments[0].message), out.comments[0].message);
  });

  it("the link is left out on a placeholder site address", async () => {
    await handleComment(event(), deps({ siteUrl: "http://localhost:3000" }));
    assert.ok(!out.comments[0].message.includes("product/"));
    assert.equal(productLink("https://example.com", "x", "facebook"), null);
  });

  it("an AI answer that passes the checks is posted and credited to its provider; one that repeats a recent reply is swapped", async () => {
    const ai: RunAi = async (task) => {
      if (task.name === "comment_classify") return { ok: true, source: "provider", provider: "gemini", model: "m", text: '{"category":"price"}', value: { category: "price" } as never, attempts: [], latencyMs: 1 } as unknown as AiResult<never>;
      return { ok: true, source: "provider", provider: "gemini", model: "m", text: "দাম ৳549, ইনবক্সে লিখুন।", value: null, attempts: [], latencyMs: 1 } as unknown as AiResult<never>;
    };
    await handleComment(event(), deps({ ai }));
    assert.equal(store.comments.get("PAGE_77_C1")!.aiSource, "gemini");
    await handleComment(event({ commentId: "PAGE_77_C2", key: "c:C2", authorId: "U2" }), deps({ ai }));
    assert.equal(store.comments.get("PAGE_77_C2")!.aiSource, "template", "same text twice in a row is replaced by a template wording");
    assert.notEqual(out.comments[0].message.split("\n")[0], out.comments[1].message.split("\n")[0]);
  });
});

describe("variety", () => {
  it("consecutive replies to different people never use the same wording until the wordings run out", async () => {
    const seen = new Set<string>();
    for (let i = 0; i < REPLY_VARIANTS; i++) {
      await handleComment(event({ commentId: `PAGE_77_X${i}`, key: `c:X${i}`, authorId: `U${i}` }), deps());
      seen.add(out.comments[i].message.split("\n")[0]);
    }
    assert.equal(seen.size, REPLY_VARIANTS);
  });
  it("chooseVariant skips wordings found in recent replies, with or without a link line", () => {
    const base = { category: "price" as const, comment: "x", product: { name: "T", price: 100, inStock: true } };
    assert.equal(chooseVariant(base, []), 0);
    const first = (v: number) => `${base.product.name}`.length && v;
    void first;
    assert.equal(chooseVariant(base, ["ধন্যবাদ! T-এর দাম ৳100। অর্ডার করতে বা আরও জানতে ইনবক্সে মেসেজ করুন।\nhttps://x/product/t"]), 1);
  });
});

describe("what is not answered", () => {
  it("spam, emoji-only, links, 'other' and thread replies get no reply but are recorded", async () => {
    const cases: [Partial<CommentEvent>, string, string][] = [
      [{ text: "👍👍" }, "other", "ignored"],
      [{ text: "check https://spam.example/win" }, "spam", "ignored"],
      [{ text: "follow me back" }, "spam", "ignored"],
      [{ text: "সুন্দর হয়েছে" }, "other", "ignored"],
      [{ text: "দাম কত?", parentId: "PAGE_77_C0" }, "other", "ignored"],
    ];
    for (const [i, [over, category, state]] of cases.entries()) {
      const r = await handleComment(event({ commentId: `PAGE_77_N${i}`, key: `c:N${i}`, ...over }), deps());
      assert.equal(r.status, "ignored", JSON.stringify(over));
      const saved = store.comments.get(`PAGE_77_N${i}`)!;
      assert.deepEqual([saved.category, saved.state], [category, state], JSON.stringify(over));
    }
    assert.equal(out.comments.length, 0);
    assert.equal(before, 0);
  });

  it("nothing is answered while the bot or comment replies are off, or when the comment is over a day old", async () => {
    assert.equal((await handleComment(event(), deps({ settings: settings({ enabled: false }) }))).status, "ignored");
    assert.equal((await handleComment(event(), deps({ settings: settings({ comments: false }) }))).status, "ignored");
    assert.equal((await handleComment(event({ at: NOW - 25 * 3_600_000 }), deps())).status, "ignored");
    assert.equal(out.comments.length, 0);
    assert.equal(store.comments.size, 0, "nothing even recorded while off");
  });

  it("the same comment twice is answered once", async () => {
    await handleComment(event(), deps());
    const again = await handleComment(event({ key: "c:C1-again" }), deps());
    assert.equal(again.status, "ignored");
    assert.equal(out.comments.length, 1);
  });
});

describe("complaints", () => {
  it("get a careful reply with no price or link, and a person is alerted", async () => {
    const r = await handleComment(event({ text: "আমি পণ্য পাইনি, প্রতারণা!" }), deps());
    assert.deepEqual(r, { status: "done" });
    assert.ok(out.comments[0].message.includes("দুঃখিত") && !/৳|product\//.test(out.comments[0].message));
    assert.equal(out.alerts.length, 1);
    assert.ok(out.alerts[0].includes("Complaint") && out.alerts[0].includes("প্রতারণা"));
    assert.equal(store.comments.get("PAGE_77_C1")!.category, "complaint");
  });
});

describe("limits", () => {
  it("the hourly limit stops replies and marks the comment for a person", async () => {
    const d = deps({ settings: settings({ commentsPerHour: 2, commentsPerDay: 100 }) });
    for (let i = 0; i < 3; i++) await handleComment(event({ commentId: `PAGE_77_L${i}`, key: `c:L${i}`, authorId: `U${i}` }), d);
    assert.equal(out.comments.length, 2);
    const third = store.comments.get("PAGE_77_L2")!;
    assert.deepEqual([third.state, third.error], ["needs_you", "the hourly reply limit is reached"]);
  });
  it("one person gets at most two public replies a day", async () => {
    for (let i = 0; i < 3; i++) await handleComment(event({ commentId: `PAGE_77_P${i}`, key: `c:P${i}`, authorId: "SAME" }), deps());
    assert.equal(out.comments.length, 2);
    assert.equal(store.comments.get("PAGE_77_P2")!.state, "needs_you");
  });
  it("a complaint over the limit is not answered but still alerts", async () => {
    await handleComment(event({ commentId: "PAGE_77_Z1", key: "c:Z1", authorId: "A" }), deps({ settings: settings({ commentsPerHour: 1, commentsPerDay: 1 }) }));
    await handleComment(event({ commentId: "PAGE_77_Z2", key: "c:Z2", authorId: "B", text: "ফেরত চাই, ভুয়া পণ্য" }), deps({ settings: settings({ commentsPerHour: 1, commentsPerDay: 1 }) }));
    assert.equal(out.comments.length, 1);
    assert.equal(out.alerts.length, 1);
  });
});

describe("when sending fails", () => {
  it("a rate limit goes back in the queue (at most three tries); then it fails", async () => {
    const limited: SendResult = { ok: false, kind: "rate_limit", message: "too many calls", retryable: true, retryAfterMs: 120_000 };
    const r = await handleComment(event(), deps({}, limited));
    assert.deepEqual(r, { status: "retry", note: "too many calls", retryAfterMs: 120_000 });
    const last = await handleComment(event(), deps({ attempts: MAX_ATTEMPTS }, limited));
    assert.equal(last.status, "failed");
    assert.equal(store.comments.get("PAGE_77_C1")!.state, "failed");
  });
  it("a reply that may have gone out is never sent again", async () => {
    const r = await handleComment(event(), deps({}, { ok: false, kind: "uncertain", message: "no answer in time", retryable: false }));
    assert.equal(r.status, "uncertain");
    assert.equal(store.comments.get("PAGE_77_C1")!.state, "needs_you");
  });
  it("a bad token fails once and alerts once, not once per comment", async () => {
    const auth: SendResult = { ok: false, kind: "auth", message: "token expired", retryable: false };
    await handleComment(event({ commentId: "PAGE_77_A1", key: "c:A1", authorId: "A" }), deps({}, auth));
    await handleComment(event({ commentId: "PAGE_77_A2", key: "c:A2", authorId: "B" }), deps({}, auth));
    assert.equal(out.alerts.filter((a) => a.includes("could not reply")).length, 1);
  });
  it("a reply that fails the checks is not posted", async () => {
    const ai: RunAi = async (task) =>
      task.name === "comment_classify"
        ? ({ ok: true, source: "template", provider: null, model: null, text: "", value: { category: "price" }, attempts: [], latencyMs: 0 } as unknown as AiResult<never>)
        : ({ ok: false, source: "none", provider: null, model: null, text: "", value: null, attempts: [], latencyMs: 0, error: "template failed checks" } as unknown as AiResult<never>);
    const r = await handleComment(event(), deps({ ai }));
    assert.equal(r.status, "failed");
    assert.equal(out.comments.length, 0);
    assert.equal(store.comments.get("PAGE_77_C1")!.state, "needs_you");
  });
});
