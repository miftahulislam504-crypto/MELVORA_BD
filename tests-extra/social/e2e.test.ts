import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { parseSocialConfig } from "../../src/lib/social/config";
import type { Env } from "../../src/lib/social/types";
import { adminClient } from "../../automation/lib/supabase";
import { runSocial, type PipelineDeps, type RunReport } from "../../automation/social/pipeline";

/**
 * Phase 6 end to end: the real job code, real PostgreSQL (through PostgREST), real picture drawing, and stand-ins for
 * Telegram and the Meta Graph API that behave like the real ones (they even fetch the picture address, as Meta does).
 */

const db = adminClient();
const config = parseSocialConfig({ hashtags: { byCategory: { "mens-fashion": ["Panjabi"] } } }).config;

/* ---------------------------------------------------------- platform stand-ins */

interface Sent {
  telegram: { caption: string; bytes: number }[];
  facebook: { url: string; caption: string }[];
  instagram: { image_url: string; caption: string }[];
  published: string[];
}
let sent: Sent;
/** Responses to give instead of success, per endpoint, used in order. */
let failures: Record<string, { status: number; body: unknown }[]>;
const cdn = new Map<string, Buffer>();
let baseUrl = "";

const isJpeg = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8;

function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const fail = (key: string) => failures[key]?.shift();
  const body = await readBody(req);

  if (url.pathname.startsWith("/cdn/")) {
    const file = cdn.get(url.pathname);
    if (!file) return send(404, {});
    res.writeHead(200, { "content-type": "image/jpeg" });
    return res.end(file);
  }
  if (url.pathname.startsWith("/photo/")) {
    const photo = await sharp({ create: { width: 700, height: 900, channels: 3, background: "#3366aa" } }).jpeg().toBuffer();
    res.writeHead(200, { "content-type": "image/jpeg" });
    return res.end(photo);
  }
  if (url.pathname.startsWith("/broken/")) {
    res.writeHead(200, { "content-type": "text/html" });
    return res.end("<html>nope</html>");
  }

  // Telegram
  if (/^\/bot[^/]+\/sendPhoto$/.test(url.pathname)) {
    const f = fail("telegram");
    if (f) return send(f.status, f.body);
    const text = body.toString("latin1");
    const caption = new TextDecoder().decode(body).match(/name="caption"\r\n\r\n([\s\S]*?)\r\n--/)?.[1] ?? "";
    sent.telegram.push({ caption, bytes: text.includes("JFIF") || body.length > 5000 ? body.length : 0 });
    return send(200, { ok: true, result: { message_id: 100 + sent.telegram.length, chat: { username: "mixshop" } } });
  }

  // Meta Graph
  const graph = url.pathname.match(/^\/v26\.0\/([^/]+)(?:\/(photos|media|media_publish))?$/);
  if (graph) {
    const [, id, edge] = graph;
    const json = body.length ? JSON.parse(body.toString()) : {};
    const fetchable = async (address: string) => {
      const r = await fetch(address);
      return r.ok && isJpeg(Buffer.from(await r.arrayBuffer()));
    };
    if (edge === "photos") {
      const f = fail("facebook");
      if (f) return send(f.status, f.body);
      if (!(await fetchable(json.url))) return send(400, { error: { message: "picture not reachable", code: 100 } });
      sent.facebook.push({ url: json.url, caption: json.caption });
      return send(200, { id: "9001", post_id: `${id}_${9000 + sent.facebook.length}` });
    }
    if (edge === "media") {
      const f = fail("instagram");
      if (f) return send(f.status, f.body);
      if (!(await fetchable(json.image_url))) return send(400, { error: { message: "media not reachable", code: 9004, error_subcode: 2207052 } });
      sent.instagram.push({ image_url: json.image_url, caption: json.caption });
      return send(200, { id: `C${sent.instagram.length}` });
    }
    if (edge === "media_publish") {
      sent.published.push(json.creation_id);
      return send(200, { id: `M-${json.creation_id}` });
    }
    if (url.searchParams.get("fields")?.includes("status_code")) return send(200, { id, status_code: "FINISHED" });
    if (url.searchParams.get("fields") === "permalink") return send(200, { id, permalink: `https://www.instagram.com/p/${id}/` });
  }
  send(404, { error: { message: `no route ${url.pathname}` } });
});

/* -------------------------------------------------------------------- helpers */

const ENV = (): Env => ({
  TELEGRAM_BOT_TOKEN: "123456:TEST-TOKEN",
  TELEGRAM_CHANNEL_ID: "@mixshop",
  TELEGRAM_API_BASE: baseUrl,
  META_PAGE_ID: "111",
  META_PAGE_ACCESS_TOKEN: "EAAB-test-page-token",
  META_IG_USER_ID: "222",
  META_GRAPH_BASE: baseUrl,
});

let alerts: string[] = [];
let clock = Date.now();

function deps(overrides: Partial<PipelineDeps> = {}): PipelineDeps {
  return {
    db,
    env: ENV(),
    siteUrl: "https://mix-shop.example",
    config,
    now: () => clock,
    random: () => 0,
    sleep: async () => {},
    notify: async (text) => {
      alerts.push(text);
      return true;
    },
    upload: async (path, data) => {
      const key = `/cdn/${path.replace(/\//g, "_")}`;
      cdn.set(key, data);
      return `${baseUrl}${key}`;
    },
    ...overrides,
  };
}

async function setSettings(value: Record<string, unknown>) {
  const { error } = await db.from("app_settings").upsert({ key: "social", value });
  assert.equal(error, null);
}
const ALL_ON = { enabled: true, per_day: 3, cooldown_days: 14, telegram: true, facebook: true, instagram: true };

async function product(n: number, o: Record<string, unknown> = {}, image: string | null = `${baseUrl}/photo/${n}.jpg`) {
  const { data, error } = await db
    .from("products")
    .insert({ supplier_product_id: 5000 + n, name: `Product ${n}`, slug: `product-${n}`, product_code: `P-${n}`, description_html: `<p>Description number ${n}.</p>`, selling_price: 549, in_stock: true, is_visible: true, ...o })
    .select("id")
    .single();
  assert.equal(error, null);
  if (image) {
    const r = await db.from("product_images").insert({ product_id: data!.id, url: image, source_url: `s${n}`, sort_order: 0, is_mirrored: true });
    assert.equal(r.error, null);
  }
  return data!.id as string;
}

const posts = async (filter?: Record<string, string>) => {
  let q = db.from("social_posts").select("*").order("id");
  for (const [k, v] of Object.entries(filter ?? {})) q = q.eq(k, v);
  const { data, error } = await q;
  assert.equal(error, null);
  return data ?? [];
};

const run = (mode: "post" | "dry-run" = "post", extra: Partial<PipelineDeps> = {}, productRef?: string): Promise<RunReport> => runSocial({ mode, productRef }, deps(extra));

async function reset() {
  sent = { telegram: [], facebook: [], instagram: [], published: [] };
  failures = {};
  alerts = [];
  clock = Date.now();
  cdn.clear();
  const wipes = [
    db.from("social_posts").delete().gt("id", 0),
    db.from("ai_runs").delete().gt("id", 0),
    db.from("ai_provider_state").delete().neq("provider", ""),
  ];
  for (const w of wipes) assert.equal((await w).error, null);
  for (const w of [db.from("product_images").delete().gt("id", 0), db.from("products").delete().not("id", "is", null), db.from("categories").delete().gt("id", 0)]) assert.equal((await w).error, null);
  await setSettings({ enabled: false, per_day: 3, cooldown_days: 14, telegram: true, facebook: false, instagram: false });
}

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

/* ---------------------------------------------------------------------- tests */

describe("switches and safety", () => {
  it("posts nothing while the master switch is off", async () => {
    await reset();
    await product(1);
    const r = await run();
    assert.match(r.stopped ?? "", /switched off/);
    assert.equal((await posts()).length, 0);
    assert.equal(sent.telegram.length, 0);
  });

  it("refuses to post links to a placeholder site address", async () => {
    await reset();
    await setSettings(ALL_ON);
    await product(1);
    const r = await run("post", { siteUrl: "http://localhost:3000" });
    assert.match(r.stopped ?? "", /NEXT_PUBLIC_SITE_URL/);
    assert.equal(sent.telegram.length, 0);
  });

  it("skips a platform whose secrets are missing, and says so", async () => {
    await reset();
    await setSettings(ALL_ON);
    await product(1);
    const env = ENV();
    delete env.META_PAGE_ACCESS_TOKEN;
    const r = await run("post", { env });
    assert.ok(r.notes.some((n) => n.includes("Facebook") && n.includes("META_PAGE_ACCESS_TOKEN")));
    assert.deepEqual((await posts()).map((p) => p.platform), ["telegram"]);
  });
});

describe("a normal post", () => {
  it("picks the best product, writes the post to all three platforms and records it", async () => {
    await reset();
    await setSettings(ALL_ON);
    const { data: cat } = await db.from("categories").insert({ name: "Men's Fashion", slug: "mens-fashion", is_visible: true }).select("id").single();
    const plain = await product(1, { category_id: cat!.id });
    const sale = await product(2, { category_id: cat!.id, selling_price: 549, compare_at_price: 729, created_at: new Date(Date.now() - 60 * 86400_000).toISOString() });
    await product(3, { in_stock: false });
    await product(4, { is_visible: false });
    await product(5, { is_discontinued: true });
    await product(6, {}, null); // no picture

    const r = await run();
    assert.equal(r.stopped, undefined, JSON.stringify(r));
    assert.ok(r.product, "a product was chosen");
    assert.ok([plain, sale].length === 2);
    assert.deepEqual(r.posts.map((p) => p.outcome), ["posted", "posted", "posted"]);
    assert.equal(r.caption?.source, "template", "no AI keys here, so the plain template wrote it");

    const rows = await posts();
    assert.equal(rows.length, 3);
    for (const row of rows) {
      assert.equal(row.status, "posted");
      assert.equal(row.attempts, 1);
      assert.ok(row.external_post_id);
      assert.ok(row.posted_at);
      assert.equal(Number(row.price), 549);
      assert.match(row.dedupe_key, /^[0-9a-f-]{36}:(telegram|facebook|instagram):\d{4}-\d{2}-\d{2}$/);
      assert.equal(row.size, "4:5");
      assert.equal(row.ai_source, "template");
    }
    // The chosen product is a real one, never the unusable ones.
    const chosen = rows[0].product_id as string;
    assert.ok([plain, sale].includes(chosen));

    // What the platforms received.
    assert.equal(sent.telegram.length, 1);
    assert.ok(sent.telegram[0].bytes > 5000, "Telegram got the picture bytes");
    assert.equal(sent.facebook.length, 1);
    assert.equal(sent.instagram.length, 1);
    assert.deepEqual(sent.published, ["C1"]);
    assert.match(sent.facebook[0].caption, /অর্ডার করুন: https:\/\/mix-shop\.example\/product\/product-\d\?utm_source=facebook/);
    assert.match(sent.facebook[0].caption, /#MIxShopBD #MensFashion #Panjabi/);
    assert.match(sent.instagram[0].caption, /ওয়েবসাইট: mix-shop\.example\/product\/product-\d\n/);
    assert.ok(!sent.instagram[0].caption.includes("utm_"));
    assert.match(sent.instagram[0].image_url, /\/cdn\/\d{4}-\d{2}_/);

    // The picture that was saved is a real 4:5 JPEG.
    const saved = [...cdn.values()][0];
    const meta = await sharp(saved).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ["jpeg", 1080, 1350]);

    // The AI router logged the template answer.
    const { data: runs } = await db.from("ai_runs").select("task, provider, success");
    assert.ok((runs ?? []).some((x) => x.task === "caption" && x.provider === "template" && x.success));
  });

  it("prefers a discounted product", async () => {
    await reset();
    await setSettings({ ...ALL_ON, facebook: false, instagram: false });
    const old = new Date(Date.now() - 90 * 86400_000).toISOString();
    await product(1, { created_at: old });
    const sale = await product(2, { created_at: old, compare_at_price: 729 });
    await run();
    assert.equal((await posts())[0].product_id, sale);
  });

  it("obeys the daily limit and the repeat gap", async () => {
    await reset();
    await setSettings({ ...ALL_ON, per_day: 2, facebook: false, instagram: false });
    await product(1);
    await product(2);
    await product(3);
    assert.equal((await run()).posts.length, 1);
    assert.equal((await run()).posts.length, 1);
    const third = await run();
    assert.match(third.stopped ?? "", /limit is reached \(2 of 2/);
    const rows = await posts();
    assert.equal(rows.length, 2);
    assert.notEqual(rows[0].product_id, rows[1].product_id, "the same product was not posted twice");
  });

  it("stops when every product was posted recently", async () => {
    await reset();
    await setSettings({ ...ALL_ON, per_day: 10, facebook: false, instagram: false });
    await product(1);
    await run();
    const r = await run();
    assert.match(r.stopped ?? "", /No product is ready/);
  });

  it("a manual product post ignores the daily limit, and the same-day duplicate guard still holds", async () => {
    await reset();
    await setSettings({ ...ALL_ON, per_day: 1, facebook: false, instagram: false });
    await product(1, { compare_at_price: 729 }); // ranks first, so the scheduled run takes it
    await product(2);
    await run();
    const manual = await run("post", {}, "P-2");
    assert.equal(manual.posts[0].outcome, "posted");
    const again = await run("post", {}, "P-2");
    assert.equal(again.posts[0].outcome, "skipped");
    assert.match(again.posts[0].detail, /already posted here today/);
    assert.equal((await posts()).length, 2);
    const unknown = await run("post", {}, "NOPE");
    assert.match(unknown.stopped ?? "", /No product with the code/);
  });

  it("skips a product whose photo cannot be used and tries the next one", async () => {
    await reset();
    await setSettings({ ...ALL_ON, facebook: false, instagram: false });
    await product(1, { compare_at_price: 729 }, `${baseUrl}/broken/1.jpg`); // would rank first, but the address returns a web page
    const good = await product(2);
    const r = await run();
    assert.ok(r.notes.some((n) => n.includes("Product 1") && n.includes("not an image")));
    assert.equal((await posts())[0].product_id, good);
  });
});

describe("failures", () => {
  it("a bad token fails at once, is not retried, and the owner is told exactly once", async () => {
    await reset();
    await setSettings({ ...ALL_ON, per_day: 10, telegram: false, instagram: false });
    await product(1);
    await product(2);
    failures.facebook = [{ status: 400, body: { error: { message: "Error validating access token", code: 190, fbtrace_id: "TR1" } } }];
    const r = await run();
    assert.equal(r.posts[0].outcome, "failed");
    const [row] = await posts();
    assert.equal(row.status, "failed");
    assert.equal(row.error_kind, "auth");
    assert.equal(row.retryable, false);
    assert.equal(row.alerted, true);
    assert.equal(alerts.length, 1);
    assert.match(alerts[0], /Facebook/);
    assert.match(alerts[0], /renew the token/);
    assert.match(alerts[0], /\/admin\/social/);
    assert.ok(!alerts[0].includes("EAAB-test-page-token"));
    await run(); // another product, fine this time
    assert.equal(alerts.length, 1, "the old failure is not reported again");
    assert.equal((await posts({ status: "failed" })).length, 1, "the failed post was not retried");
  });

  it("a server error is retried later, with a wait, and then succeeds", async () => {
    await reset();
    await setSettings({ ...ALL_ON, per_day: 1, telegram: false, instagram: false });
    await product(1);
    failures.facebook = [{ status: 500, body: { error: { message: "Unexpected error", code: 1 } } }];
    const first = await run();
    assert.equal(first.posts[0].outcome, "retry-later");
    let [row] = await posts();
    assert.equal(row.status, "failed");
    assert.equal(row.attempts, 1);
    assert.ok(row.next_attempt_at);
    assert.equal(alerts.length, 0, "not reported while retries remain");

    const tooSoon = await run();
    assert.equal(tooSoon.retried.length, 0, "waits for next_attempt_at");

    clock += 40 * 60_000;
    const later = await run();
    assert.equal(later.retried[0].outcome, "posted");
    [row] = await posts();
    assert.equal(row.status, "posted");
    assert.equal(row.attempts, 2);
    assert.equal(row.error, null);
    assert.equal(sent.facebook.length, 1);
  });

  it("gives up after the attempts are used and then alerts once", async () => {
    await reset();
    await setSettings({ ...ALL_ON, per_day: 1, telegram: false, instagram: false });
    await product(1);
    const boom = { status: 500, body: { error: { message: "Unexpected error", code: 1 } } };
    failures.facebook = [boom, boom, boom, boom];
    await run();
    clock += 40 * 60_000;
    await run();
    assert.equal(alerts.length, 0);
    clock += 40 * 60_000;
    const last = await run();
    assert.equal(last.retried[0].outcome, "failed");
    const [row] = await posts();
    assert.equal(row.attempts, 3);
    assert.equal(row.alerted, true);
    assert.equal(alerts.length, 1);
    clock += 40 * 60_000;
    await run();
    assert.equal(failures.facebook.length, 1, "no fourth attempt");
    assert.equal(alerts.length, 1);
  });

  it("does not retry when the price changed or the product went out of stock", async () => {
    await reset();
    await setSettings({ ...ALL_ON, per_day: 5, telegram: false, instagram: false });
    const a = await product(1);
    const b = await product(2);
    const boom = { status: 500, body: { error: { message: "Unexpected error", code: 1 } } };
    failures.facebook = [boom, boom];
    await run();
    await run();
    const rows = await posts();
    assert.equal(rows.length, 2);
    const [first, second] = rows;
    const priced = first.product_id as string;
    const stocked = second.product_id as string;
    assert.ok([a, b].includes(priced) && [a, b].includes(stocked));
    await db.from("products").update({ selling_price: 579 }).eq("id", priced);
    await db.from("products").update({ in_stock: false }).eq("id", stocked);
    clock += 40 * 60_000;
    const r = await run();
    assert.deepEqual(r.retried.map((x) => x.outcome), ["skipped", "skipped"]);
    assert.ok(r.retried.some((x) => x.detail.includes("price changed (549 to 579)")));
    assert.ok(r.retried.some((x) => x.detail.includes("out of stock")));
    assert.equal(sent.facebook.length, 0, "nothing wrong was posted");
    assert.deepEqual((await posts()).map((p) => p.status), ["skipped", "skipped"]);
  });

  it("a lost answer is 'uncertain': never retried, and the owner is told", async () => {
    await reset();
    await setSettings({ ...ALL_ON, per_day: 1, telegram: false, instagram: false });
    await product(1);
    // Instagram: the container is made, the publish step answers with a server error.
    await setSettings({ ...ALL_ON, per_day: 1, telegram: false, facebook: false });
    const original = server.listeners("request")[0] as (req: http.IncomingMessage, res: http.ServerResponse) => void;
    server.removeAllListeners("request");
    server.on("request", (req, res) => {
      if (req.url?.endsWith("/media_publish")) {
        res.writeHead(500, { "content-type": "application/json" });
        return res.end(JSON.stringify({ error: { message: "Unexpected error", code: 2 } }));
      }
      original(req, res);
    });
    try {
      const r = await run();
      assert.equal(r.posts[0].outcome, "failed");
    } finally {
      server.removeAllListeners("request");
      server.on("request", original);
    }
    const [row] = await posts();
    assert.equal(row.error_kind, "uncertain");
    assert.equal(row.retryable, false);
    assert.equal(alerts.length, 1);
    clock += 3600_000;
    await run();
    assert.equal(sent.instagram.length, 1, "no second container was made");
  });

  it("marks a post left 'queued' by a stopped job for a person to check", async () => {
    await reset();
    await setSettings({ ...ALL_ON, per_day: 5, telegram: true, facebook: false, instagram: false });
    const id = await product(1);
    const old = new Date(Date.now() - 2 * 3600_000).toISOString();
    const ins = await db.from("social_posts").insert({ product_id: id, platform: "telegram", status: "queued", caption: "x", image_url: `${baseUrl}/photo/1.jpg`, created_at: old, dedupe_key: "stuck-1" });
    assert.equal(ins.error, null);
    const r = await run();
    assert.ok(r.notes.some((n) => n.includes("left unfinished")));
    const [row] = await posts({ dedupe_key: "stuck-1" });
    assert.equal(row.status, "failed");
    assert.equal(row.error_kind, "uncertain");
    assert.equal(row.retryable, false);
    assert.ok(alerts.some((a) => a.includes("uncertain")));
  });
});

describe("dry run", () => {
  it("writes the pictures and texts to a folder and changes nothing in the database", async () => {
    await reset();
    await product(1, { compare_at_price: 729 });
    const out = mkdtempSync(join(tmpdir(), "social-"));
    const r = await run("dry-run", { outDir: out });
    assert.equal(r.mode, "dry-run");
    assert.equal(sent.telegram.length, 0);
    assert.equal((await posts()).length, 0);
    const files = readdirSync(out).sort();
    assert.deepEqual(files, ["P-1-4x5.jpg", "P-1-telegram.txt"]);
    assert.ok(existsSync(join(out, "P-1-4x5.jpg")));
    assert.match(readFileSync(join(out, "P-1-telegram.txt"), "utf8"), /অর্ডার করুন: https:\/\/mix-shop\.example\/product\/product-1/);
    const { data: runs } = await db.from("ai_runs").select("id");
    assert.equal((runs ?? []).length, 0, "a dry run writes no AI log either");
  });
});

describe("dry run without keys", () => {
  it("still shows the text and picture for every platform when nothing is switched on or configured", async () => {
    await reset();
    await setSettings({ enabled: false, per_day: 3, cooldown_days: 14, telegram: false, facebook: false, instagram: false });
    await product(1);
    const out = mkdtempSync(join(tmpdir(), "social-"));
    const r = await run("dry-run", { outDir: out, env: {} });
    assert.equal(r.stopped, undefined);
    assert.deepEqual(r.posts.map((p) => p.platform), ["telegram", "facebook", "instagram"]);
    assert.deepEqual(readdirSync(out).sort(), ["P-1-4x5.jpg", "P-1-facebook.txt", "P-1-instagram.txt", "P-1-telegram.txt"]);
  });
});

describe("the migration's candidate rule", () => {
  it("returns new products first, then discounted ones, and excludes anything unusable", async () => {
    await reset();
    const old = new Date(Date.now() - 90 * 86400_000).toISOString();
    await product(1, { created_at: old });
    await product(2, { created_at: old, compare_at_price: 729 });
    const fresh = await product(3);
    await product(4, { in_stock: false });
    await product(5, {}, null);
    const { data, error } = await db.rpc("social_candidates", { p_cooldown_days: 14, p_new_days: 7, p_limit: 300 });
    assert.equal(error, null);
    const rows = data as { id: string; name: string }[];
    assert.deepEqual(rows.map((r) => r.name), ["Product 3", "Product 2", "Product 1"]);
    assert.equal(rows[0].id, fresh);
  });
});

describe("the admin screen's server code", () => {
  it("reads the overview, saves settings, and retries or skips a failed post", async () => {
    // admin-social.ts imports "server-only", which only loads under the react-server condition (run.sh sets it).
    const admin = await import("../../src/lib/admin-social");
    await reset();
    await setSettings({ ...ALL_ON, per_day: 5, telegram: false, instagram: false });
    await product(1);
    failures.facebook = [{ status: 400, body: { error: { message: "Error validating access token", code: 190 } } }];
    await run();

    let o = await admin.getSocialOverview(db, ENV());
    assert.ok(o.ok);
    if (!o.ok) return;
    assert.equal(o.data.settings.enabled, true);
    assert.equal(o.data.postedToday, 1);
    assert.equal(o.data.needsYou, 1);
    assert.equal(o.data.recent[0].state, "needs_you");
    assert.equal(o.data.recent[0].productName, "Product 1");
    assert.equal(o.data.recent[0].productCode, "P-1");
    assert.deepEqual(o.data.platforms.map((p) => [p.platform, p.on, p.ready]), [["telegram", false, true], ["facebook", true, true], ["instagram", false, true]]);
    assert.ok(!JSON.stringify(o.data).includes("EAAB-test-page-token"));

    await admin.saveSocialSettings(db, { enabled: false, perDay: 2, cooldownDays: 7, platforms: { telegram: true, facebook: false, instagram: false } });
    o = await admin.getSocialOverview(db, ENV());
    assert.ok(o.ok && !o.data.settings.enabled && o.data.settings.perDay === 2 && o.data.settings.cooldownDays === 7 && o.data.settings.platforms.telegram);

    const id = (await posts())[0].id as number;
    assert.equal(await admin.retryPost(db, id), true);
    const [afterRetry] = await posts();
    assert.deepEqual([afterRetry.status, afterRetry.attempts, afterRetry.retryable, afterRetry.alerted], ["failed", 0, true, false]);
    assert.equal(await admin.retryPost(db, 999999), false);

    assert.equal(await admin.skipPost(db, id), true);
    const [afterSkip] = await posts();
    assert.equal(afterSkip.status, "skipped");
    assert.equal(await admin.skipPost(db, id), false, "a skipped post cannot be skipped again");
    assert.equal(await admin.retryPost(db, id), false, "only a failed post can be retried");
  });
});
