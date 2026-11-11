import assert from "node:assert/strict";
import { test } from "node:test";
import { parseWebhook } from "./parse";
import { BOT_METADATA } from "./types";

const PAGE = "PAGE1";
const NOW = Date.parse("2026-11-09T06:00:00Z");
const page = (entry: Record<string, unknown>) => ({ object: "page", entry: [{ id: PAGE, time: 1, ...entry }] });
const parse = (body: unknown) => parseWebhook(body, { now: NOW });

test("a text message becomes one Messenger event", () => {
  const r = parse(page({ messaging: [{ sender: { id: "U1" }, recipient: { id: PAGE }, timestamp: 1_762_668_000_000, message: { mid: "m_1", text: "  দাম  কত?\n" } }] }));
  assert.deepEqual(r.events, [{ source: "messenger", key: "m:m_1", psid: "U1", text: "দাম কত?", payload: null, attachment: false, at: 1_762_668_000_000 }]);
});

test("a quick-reply tap carries its payload, a button tap (postback) too", () => {
  const r = parse(
    page({
      messaging: [
        { sender: { id: "U1" }, timestamp: 5, message: { mid: "m_2", text: "হ্যাঁ, অর্ডার করুন", quick_reply: { payload: "CONFIRM" } } },
        { sender: { id: "U1" }, timestamp: 6, postback: { title: "Get started", payload: "GET_STARTED" } },
      ],
    }),
  );
  assert.equal(r.events.length, 2);
  assert.equal(r.events[0].source === "messenger" && r.events[0].payload, "CONFIRM");
  assert.equal(r.events[1].source === "messenger" && r.events[1].payload, "GET_STARTED");
  assert.equal(r.events[1].key, "pb:U1:6:GET_STARTED");
});

test("a picture with no text is an attachment message; an empty message is skipped", () => {
  const r = parse(page({ messaging: [{ sender: { id: "U1" }, message: { mid: "m_3", attachments: [{ type: "image", payload: { url: "https://x/y.jpg" } }] } }, { sender: { id: "U1" }, message: { mid: "m_4", text: "   " } }] }));
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].source === "messenger" && r.events[0].attachment, true);
  assert.equal(r.skipped, 1);
});

test("echoes: ours are skipped, a person typing in the Page inbox is an echo event for the customer", () => {
  const r = parse(
    page({
      messaging: [
        { sender: { id: PAGE }, recipient: { id: "U1" }, timestamp: 1_762_668_000_009, message: { mid: "m_5", is_echo: true, text: "bot", metadata: BOT_METADATA } },
        { sender: { id: PAGE }, recipient: { id: "U1" }, timestamp: 1_762_668_000_010, message: { mid: "m_6", is_echo: true, text: "hello from a human", app_id: 1 } },
      ],
    }),
  );
  assert.deepEqual(r.events, [{ source: "echo", key: "e:m_6", psid: "U1", byBot: false, at: 1_762_668_000_010 }]);
  assert.equal(r.skipped, 1);
});

test("delivery receipts, reads and messages from the Page itself are skipped", () => {
  const r = parse(page({ messaging: [{ sender: { id: "U1" }, delivery: { mids: ["m"] } }, { sender: { id: "U1" }, read: { watermark: 1 } }, { sender: { id: PAGE }, message: { mid: "m_7", text: "x" } }] }));
  assert.equal(r.events.length, 0);
  assert.equal(r.skipped, 3);
});

test("a Facebook comment on a post; a reply to a comment keeps its parent, a top-level one does not", () => {
  const change = (value: Record<string, unknown>) => ({ field: "feed", value: { item: "comment", verb: "add", created_time: 1_762_668_000, ...value } });
  const r = parse(
    page({
      changes: [
        change({ comment_id: "P_1", post_id: "PAGE1_77", parent_id: "PAGE1_77", from: { id: "U9", name: "Rahim" }, message: "price?" }),
        change({ comment_id: "P_2", post_id: "PAGE1_77", parent_id: "P_1", from: { id: "U8", name: "Karim" }, message: "me too" }),
      ],
    }),
  );
  assert.equal(r.events.length, 2);
  const [a, b] = r.events;
  assert.ok(a.source === "fb_comment" && b.source === "fb_comment");
  assert.deepEqual({ k: a.key, post: a.postId, parent: a.parentId, who: a.authorName, at: a.at }, { k: "c:P_1", post: "PAGE1_77", parent: null, who: "Rahim", at: 1_762_668_000_000 });
  assert.equal(b.parentId, "P_1");
});

test("the Page's own comments, edits, removals, likes and other feed items are skipped", () => {
  const r = parse(
    page({
      changes: [
        { field: "feed", value: { item: "comment", verb: "add", comment_id: "P_3", post_id: "x", from: { id: PAGE, name: "MIx Shop BD" }, message: "our reply" } },
        { field: "feed", value: { item: "comment", verb: "edited", comment_id: "P_4", from: { id: "U1" }, message: "edit" } },
        { field: "feed", value: { item: "comment", verb: "remove", comment_id: "P_5", from: { id: "U1" } } },
        { field: "feed", value: { item: "like", verb: "add", from: { id: "U1" } } },
        { field: "feed", value: { item: "post", verb: "add", from: { id: "U1" } } },
        { field: "ratings", value: {} },
      ],
    }),
  );
  assert.equal(r.events.length, 0);
  assert.equal(r.skipped, 6);
  const withSelf = parseWebhook(page({ changes: [{ field: "feed", value: { item: "comment", verb: "add", comment_id: "P_9", post_id: "x", from: { id: "OTHERPAGEID" }, message: "m" } }] }), { selfIds: ["OTHERPAGEID"], now: NOW });
  assert.equal(withSelf.events.length, 0, "ids passed as selfIds are skipped too");
});

test("an Instagram comment and one made by the account itself", () => {
  const r = parseWebhook(
    { object: "instagram", entry: [{ id: "IG1", time: 1, changes: [{ field: "comments", value: { id: "17900", text: "দাম কত?", from: { id: "IGU1", username: "rahim_bd" }, media: { id: "MEDIA1", media_product_type: "FEED" } } }, { field: "comments", value: { id: "17901", text: "reply", from: { id: "IG1", username: "mixshop" }, media: { id: "MEDIA1" } } }, { field: "mentions", value: {} }] }] },
    { now: NOW },
  );
  assert.equal(r.events.length, 1);
  const e = r.events[0];
  assert.ok(e.source === "ig_comment");
  assert.deepEqual({ k: e.key, post: e.postId, who: e.authorName, text: e.text, at: e.at }, { k: "ic:17900", post: "MEDIA1", who: "rahim_bd", text: "দাম কত?", at: NOW });
  assert.equal(r.skipped, 2);
});

test("garbage never throws and gives nothing", () => {
  for (const body of [null, undefined, "x", 5, [], {}, { object: "user" }, { object: "page" }, { object: "page", entry: "no" }, { object: "page", entry: [null, 3, { messaging: "x", changes: 4 }] }, { object: "page", entry: [{ messaging: [null, { message: 5 }, { sender: 7 }] }] }]) {
    const r = parse(body);
    assert.equal(r.events.length, 0);
  }
});

test("control characters are removed and very long text is cut", () => {
  const r = parse(page({ messaging: [{ sender: { id: "U1" }, timestamp: 1, message: { mid: "m_8", text: `a\u0000b\u0007c ${"x".repeat(5000)}` } }] }));
  const e = r.events[0];
  assert.ok(e.source === "messenger");
  assert.ok(e.text.startsWith("a b c xxx") && e.text.length === 1000);
});
