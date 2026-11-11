import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { processBatch, processEvent, type BotContext, type EventQueue } from "./process";
import { NOW, POLO, SITE, MemoryStore, settings, templateAi } from "./test-helpers";
import type { BotEvent, EventRow, EventStatus } from "./types";

class MemoryQueue implements EventQueue {
  rows: (EventRow & { note: string | null; runAfter: number; status: EventStatus })[] = [];
  private id = 0;
  async enqueue(events: BotEvent[], now: number) {
    const ids: number[] = [];
    for (const event of events) {
      if (this.rows.some((r) => r.event.key === event.key)) continue;
      this.rows.push({ id: ++this.id, event, status: "pending", attempts: 0, sendState: null, receivedAt: now, note: null, runAfter: now });
      ids.push(this.id);
    }
    return ids;
  }
  async claim(limit: number, ids?: number[]) {
    const due = this.rows.filter((r) => r.status === "pending" && r.runAfter <= NOW && (!ids || ids.includes(r.id))).slice(0, limit);
    for (const r of due) {
      r.status = "processing";
      r.attempts += 1;
    }
    return due.map((r) => ({ ...r }));
  }
  async markSending(id: number) {
    this.rows.find((r) => r.id === id)!.sendState = "sending";
  }
  async finish(id: number, status: EventStatus, note: string | null, _now: number, runAfter?: number) {
    const r = this.rows.find((x) => x.id === id)!;
    Object.assign(r, { status, note });
    if (runAfter !== undefined) r.runAfter = runAfter;
  }
}

let store: MemoryStore;
let queue: MemoryQueue;
let sentComments: string[];
let sentMessages: string[];
let failLoad = false;

function ctx(over: Partial<BotContext> = {}): BotContext {
  return {
    store,
    queue,
    loadSettings: async () => {
      if (failLoad) throw new Error("database unreachable");
      return settings();
    },
    siteUrl: SITE,
    now: () => NOW,
    ai: templateAi,
    sendComment: async (_p, _c, m) => (sentComments.push(m), { ok: true, id: `r${sentComments.length}` }),
    sendMessage: async (_p, r) => (sentMessages.push(r.text), { ok: true, id: `s${sentMessages.length}` }),
    alert: async () => {},
    placeOrder: async () => ({ status: 200, body: { ok: true } }),
    ...over,
  };
}

const comment: BotEvent = { source: "fb_comment", key: "c:1", commentId: "P_1", postId: "P", parentId: null, authorId: "U1", authorName: "A", text: "দাম কত?", at: NOW - 1000 };
const message: BotEvent = { source: "messenger", key: "m:1", psid: "U2", text: "MS-4821 দাম", payload: null, attachment: false, at: NOW - 1000 };

beforeEach(() => {
  store = new MemoryStore();
  store.posts.push({ socialPostId: 1, platform: "facebook", externalId: "P", productId: POLO.id });
  queue = new MemoryQueue();
  sentComments = [];
  sentMessages = [];
  failLoad = false;
});

describe("the queue", () => {
  it("a batch runs each kind of event and records how each ended", async () => {
    await queue.enqueue([comment, message, { source: "echo", key: "e:1", psid: "nobody", byBot: false, at: NOW }], NOW);
    const r = await processBatch(ctx());
    assert.deepEqual(r, { claimed: 3, done: 2, ignored: 1, failed: 0, uncertain: 0, retry: 0 });
    assert.equal(sentComments.length, 1);
    assert.equal(sentMessages.length, 1);
    assert.deepEqual(queue.rows.map((x) => x.status), ["done", "done", "ignored"]);
  });

  it("the same delivery from Meta twice is queued once, and an event is never run twice", async () => {
    assert.deepEqual(await queue.enqueue([comment], NOW), [1]);
    assert.deepEqual(await queue.enqueue([comment], NOW), []);
    await processBatch(ctx());
    const second = await processBatch(ctx());
    assert.equal(second.claimed, 0);
    assert.equal(sentComments.length, 1);
  });

  it("only the asked-for events are taken when ids are given", async () => {
    await queue.enqueue([comment, message], NOW);
    const r = await processBatch(ctx(), { ids: [2] });
    assert.equal(r.claimed, 1);
    assert.equal(queue.rows[0].status, "pending");
  });
});

describe("when something goes wrong", () => {
  it("a crash before anything was sent puts the event back for later, a few times, then gives up", async () => {
    await queue.enqueue([comment], NOW);
    failLoad = true;
    assert.deepEqual(await processBatch(ctx()), { claimed: 1, done: 0, ignored: 0, failed: 0, uncertain: 0, retry: 1 });
    assert.equal(queue.rows[0].status, "pending");
    assert.equal(queue.rows[0].runAfter, NOW + 60_000);
    assert.equal((await processBatch(ctx())).claimed, 0, "not due yet");
    queue.rows[0].runAfter = NOW;
    queue.rows[0].attempts = 2;
    const r = await processBatch(ctx());
    assert.equal(r.failed, 1);
    assert.equal(queue.rows[0].note, "database unreachable");
  });

  it("a crash after the reply was on its way is 'uncertain' and never run again", async () => {
    await queue.enqueue([comment], NOW);
    const [row] = await queue.claim(1);
    row.sendState = "sending";
    failLoad = true;
    assert.equal(await processEvent(row, ctx()), "uncertain");
    assert.equal(queue.rows[0].status, "uncertain");
  });

  it("an alert that fails does not stop the reply", async () => {
    await queue.enqueue([{ ...comment, text: "ফেরত চাই, ভুয়া পণ্য" }], NOW);
    const r = await processBatch(ctx({ alert: async () => { throw new Error("telegram down"); } }));
    assert.equal(r.done, 1);
    assert.equal(sentComments.length, 1);
  });

  it("a retry outcome from a handler comes back later", async () => {
    await queue.enqueue([comment], NOW);
    const r = await processBatch(ctx({ sendComment: async () => ({ ok: false, kind: "rate_limit", message: "slow down", retryable: true, retryAfterMs: 120_000 }) }));
    assert.equal(r.retry, 1);
    assert.deepEqual([queue.rows[0].status, queue.rows[0].runAfter, queue.rows[0].note], ["pending", NOW + 120_000, "slow down"]);
  });
});
