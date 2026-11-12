import assert from "node:assert/strict";
import { test } from "node:test";
import {
  countdownParts, DEFAULT_HOME, flashIsLive, fromDhakaInput, liveBanners, parseHomeContent, productCountLabel, safeHref, splitHeadline, toBanner, toDhakaInput, validateBanner, validateHomeContent,
} from "./home-content";

test("parseHomeContent falls back to the defaults for empty or broken data", () => {
  assert.deepEqual(parseHomeContent({}), { ...DEFAULT_HOME, offer: { ...DEFAULT_HOME.offer, imageUrl: null } });
  assert.deepEqual(parseHomeContent(null), parseHomeContent({}));
  assert.deepEqual(parseHomeContent("nonsense").announcement.items, DEFAULT_HOME.announcement.items);
});

test("parseHomeContent keeps valid values and drops bad items and unsafe links", () => {
  const c = parseHomeContent({
    announcement: { enabled: false, items: [{ icon: "truck", text: "Free delivery" }, { icon: "nope", text: "x" }, { icon: "cash", text: "" }], links: [{ icon: "pin", label: "Track", href: "javascript:alert(1)" }, { icon: "help", label: "Help", href: "/contact" }] },
    offer: { title: "Big sale", ctaHref: "//evil.example", imageUrl: "http://insecure.example/a.png" },
  });
  assert.equal(c.announcement.enabled, false);
  assert.deepEqual(c.announcement.items, [{ icon: "truck", text: "Free delivery" }]);
  assert.deepEqual(c.announcement.links, [{ icon: "help", label: "Help", href: "/contact" }]);
  assert.equal(c.offer.title, "Big sale");
  assert.equal(c.offer.ctaHref, DEFAULT_HOME.offer.ctaHref);
  assert.equal(c.offer.imageUrl, null);
});

test("safeHref allows site paths and https only", () => {
  assert.equal(safeHref("/deals"), "/deals");
  assert.equal(safeHref("https://example.com/a"), "https://example.com/a");
  for (const bad of ["//x.com", "http://x.com", "javascript:alert(1)", "/a b", "", "data:text/html,x", 5, null]) assert.equal(safeHref(bad), null);
});

test("validateHomeContent reports every problem by field", () => {
  const good = validateHomeContent(DEFAULT_HOME);
  assert.ok(good.ok);
  const bad = validateHomeContent({
    ...DEFAULT_HOME,
    announcement: { ...DEFAULT_HOME.announcement, items: [{ icon: "truck", text: "" }], links: [{ icon: "pin", label: "Track", href: "ftp://x" }] },
    flash: { ...DEFAULT_HOME.flash, endsAt: "not a date" },
  });
  assert.ok(!bad.ok);
  if (!bad.ok) {
    assert.ok(bad.errors["announcement.items.0.text"]);
    assert.ok(bad.errors["announcement.links.0.href"]);
    assert.ok(bad.errors["flash.endsAt"]);
  }
});

test("banners: rows are checked, filtered by date and ordered", () => {
  assert.equal(toBanner({ id: 1 }), null);
  assert.equal(toBanner({ id: 0, title: "x" }), null);
  const b = toBanner({ id: 3, title: "Hi", cta_label: "Go", cta_href: "javascript:x", image_url: "http://x.com/a.png", sort_order: 2 });
  assert.ok(b);
  assert.equal(b.ctaHref, null);
  assert.equal(b.ctaLabel, null);
  assert.equal(b.imageUrl, null);

  const now = new Date("2026-11-12T00:00:00Z");
  const mk = (id: number, extra: Record<string, unknown>) => toBanner({ id, title: `t${id}`, sort_order: 0, ...extra })!;
  const list = [mk(3, {}), mk(1, { starts_at: "2026-12-01T00:00:00Z" }), mk(2, { ends_at: "2026-11-01T00:00:00Z" }), mk(4, { is_active: false }), mk(5, { sort_order: -0 })];
  assert.deepEqual(liveBanners(list, now).map((x) => x.id), [3, 5]);
});

test("validateBanner checks the headline, links, highlight and dates", () => {
  assert.ok(!validateBanner({}).ok);
  const ok = validateBanner({ title: "Everyday style, delivered to your door.", highlight: "door.", ctaLabel: "Shop", ctaHref: "/shop", imageUrl: "https://x.com/a.png", sortOrder: "2", isActive: true });
  assert.ok(ok.ok);
  if (ok.ok) assert.equal(ok.row.sort_order, 2);
  const bad = validateBanner({ title: "Hello", highlight: "world", ctaLabel: "Go", imageUrl: "http://x.com/a.png", startsAt: "2026-02-01T00:00:00Z", endsAt: "2026-01-01T00:00:00Z" });
  assert.ok(!bad.ok);
  if (!bad.ok) for (const key of ["highlight", "ctaHref", "imageUrl", "endsAt"]) assert.ok(bad.errors[key], key);
});

test("splitHeadline puts the highlight in the middle", () => {
  assert.deepEqual(splitHeadline("Everyday style, delivered to your door.", "door."), ["Everyday style, delivered to your ", "door.", ""]);
  assert.deepEqual(splitHeadline("Hello", null), ["Hello", "", ""]);
  assert.deepEqual(splitHeadline("Hello", "x"), ["Hello", "", ""]);
});

test("countdownParts counts down and stops at zero", () => {
  const now = Date.parse("2026-11-12T00:00:00Z");
  assert.deepEqual(countdownParts("2026-11-13T01:02:03Z", now), { days: 1, hours: 1, minutes: 2, seconds: 3, done: false });
  assert.equal(countdownParts("2026-11-11T00:00:00Z", now).done, true);
  assert.equal(countdownParts(null, now).done, true);
  assert.equal(countdownParts("garbage", now).done, true);
});

test("flashIsLive needs the switch on and a future end time", () => {
  const now = Date.parse("2026-11-12T00:00:00Z");
  const flash = { enabled: true, title: "F", subtitle: "", endsAt: "2026-11-20T00:00:00Z" };
  assert.equal(flashIsLive(flash, now), true);
  assert.equal(flashIsLive({ ...flash, enabled: false }, now), false);
  assert.equal(flashIsLive({ ...flash, endsAt: null }, now), false);
  assert.equal(flashIsLive({ ...flash, endsAt: "2026-11-01T00:00:00Z" }, now), false);
});

test("Bangladesh time conversion round-trips", () => {
  assert.equal(fromDhakaInput("2026-11-20T23:59"), "2026-11-20T17:59:00.000Z");
  assert.equal(toDhakaInput("2026-11-20T17:59:00.000Z"), "2026-11-20T23:59");
  assert.equal(toDhakaInput(fromDhakaInput("2026-01-01T00:00")), "2026-01-01T00:00");
  assert.equal(fromDhakaInput(""), "");
  assert.equal(fromDhakaInput("2026-13-45T99:99"), "");
  assert.equal(toDhakaInput(null), "");
});

test("productCountLabel follows the design for large counts and is exact for small ones", () => {
  assert.equal(productCountLabel(556), "556+ products");
  assert.equal(productCountLabel(1), "1 product");
  assert.equal(productCountLabel(7), "7 products");
  assert.equal(productCountLabel(0), "");
  assert.equal(productCountLabel(null), "");
});
