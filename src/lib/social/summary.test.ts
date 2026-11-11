import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_SOCIAL_CONFIG, DEFAULT_SOCIAL_SETTINGS } from "./config";
import { postState, summarizeSocial, type PostRowForView } from "./summary";

const row = (o: Partial<PostRowForView> = {}): PostRowForView => ({
  id: 1,
  platform: "telegram",
  status: "posted",
  caption: "ক্যাপশন\n\nঅর্ডার করুন: https://x.example",
  image_url: "https://cdn.example/1.jpg",
  external_url: "https://t.me/mixshop/5",
  error: null,
  error_kind: null,
  attempts: 1,
  retryable: true,
  created_at: "2026-11-09T05:00:00Z",
  posted_at: "2026-11-09T05:00:05Z",
  next_attempt_at: null,
  product_name: "Polo",
  product_code: "P-1",
  ...o,
});

describe("postState", () => {
  it("tells a person what to do", () => {
    assert.equal(postState({ status: "posted", retryable: true, attempts: 1 }, 3), "posted");
    assert.equal(postState({ status: "queued", retryable: true, attempts: 0 }, 3), "queued");
    assert.equal(postState({ status: "skipped", retryable: true, attempts: 0 }, 3), "skipped");
    assert.equal(postState({ status: "failed", retryable: true, attempts: 1 }, 3), "retrying");
    assert.equal(postState({ status: "failed", retryable: true, attempts: 3 }, 3), "needs_you");
    assert.equal(postState({ status: "failed", retryable: false, attempts: 1 }, 3), "needs_you");
  });
});

describe("summarizeSocial", () => {
  const input = (recent: PostRowForView[], env = {}) => ({ settings: { ...DEFAULT_SOCIAL_SETTINGS, enabled: true }, config: DEFAULT_SOCIAL_CONFIG, env, recent, todayCount: 2, warnings: [] });

  it("lists platforms with what is missing, names only", () => {
    const o = summarizeSocial(input([], { TELEGRAM_BOT_TOKEN: "very-secret-value", TELEGRAM_CHANNEL_ID: "@x" }));
    assert.deepEqual(o.platforms.map((p) => [p.platform, p.on, p.ready]), [["telegram", true, true], ["facebook", false, false], ["instagram", false, false]]);
    assert.deepEqual(o.platforms[1].missing, ["META_PAGE_ID", "META_PAGE_ACCESS_TOKEN"]);
    assert.ok(!JSON.stringify(o).includes("very-secret-value"));
    assert.equal(o.postedToday, 2);
  });

  it("counts posts that need the owner and offers the right buttons", () => {
    const o = summarizeSocial(input([row(), row({ id: 2, status: "failed", retryable: false, error: "token", error_kind: "auth" }), row({ id: 3, status: "failed", attempts: 1 }), row({ id: 4, status: "queued" }), row({ id: 5, status: "skipped" })]));
    assert.equal(o.needsYou, 1);
    assert.deepEqual(o.recent.map((r) => [r.state, r.canRetry, r.canSkip]), [["posted", false, false], ["needs_you", true, true], ["retrying", true, true], ["queued", false, true], ["skipped", false, false]]);
  });

  it("shortens the caption and handles a removed product", () => {
    const o = summarizeSocial(input([row({ caption: "ক".repeat(500), product_name: null, product_code: null })]));
    assert.equal(o.recent[0].captionPreview.length, 220);
    assert.equal(o.recent[0].productName, "(product removed)");
  });
});
