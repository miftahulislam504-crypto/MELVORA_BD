import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_SOCIAL_CONFIG, DEFAULT_SOCIAL_SETTINGS, parseSocialConfig, parseSocialSettings, platformReadiness, toStoredSocial, validateSocialSettings } from "./config";
import raw from "../../../config/social.json";

describe("config/social.json", () => {
  it("parses without warnings", () => {
    const { config, warnings } = parseSocialConfig(raw);
    assert.deepEqual(warnings, []);
    assert.equal(config.platforms.instagram.size, "4:5");
    assert.equal(config.hashtags.base[0], "MIxShopBD");
  });
});

describe("parseSocialConfig", () => {
  it("uses defaults for nothing", () => {
    assert.deepEqual(parseSocialConfig(undefined).config, DEFAULT_SOCIAL_CONFIG);
    assert.deepEqual(parseSocialConfig(undefined).warnings, []);
  });
  it("reports a bad value and keeps the default for that field only", () => {
    const { config, warnings } = parseSocialConfig({ maxAttempts: 0, newProductDays: 3, platforms: { telegram: { size: "2:1" }, facebook: { size: "1:1" } } });
    assert.equal(config.maxAttempts, DEFAULT_SOCIAL_CONFIG.maxAttempts);
    assert.equal(config.newProductDays, 3);
    assert.equal(config.platforms.telegram.size, "4:5");
    assert.equal(config.platforms.facebook.size, "1:1");
    assert.equal(warnings.length, 2);
  });
  it("lowercases category keys and ignores empty tag lists", () => {
    const { config, warnings } = parseSocialConfig({ hashtags: { byCategory: { "Mens-Fashion": ["Panjabi"], empty: [] } } });
    assert.deepEqual(config.hashtags.byCategory, { "mens-fashion": ["Panjabi"] });
    assert.equal(warnings.length, 1);
  });
  it("limits the edge crop", () => {
    assert.equal(parseSocialConfig({ image: { cropEdgesPercent: 40 } }).config.image.cropEdgesPercent, 0);
    assert.equal(parseSocialConfig({ image: { cropEdgesPercent: 6 } }).config.image.cropEdgesPercent, 6);
  });
});

describe("social settings", () => {
  it("start switched off, with Telegram only", () => {
    const s = parseSocialSettings(undefined);
    assert.equal(s.enabled, false);
    assert.deepEqual(s.platforms, { telegram: true, facebook: false, instagram: false });
    assert.deepEqual(s, DEFAULT_SOCIAL_SETTINGS);
  });
  it("read the stored row", () => {
    const s = parseSocialSettings({ enabled: true, per_day: 2, cooldown_days: 30, telegram: true, facebook: true, instagram: false });
    assert.deepEqual(s, { enabled: true, perDay: 2, cooldownDays: 30, platforms: { telegram: true, facebook: true, instagram: false } });
  });
  it("fall back field by field", () => {
    assert.equal(parseSocialSettings({ enabled: "yes", per_day: 99 }).enabled, false);
    assert.equal(parseSocialSettings({ per_day: 99 }).perDay, 3);
  });
  it("round-trip through the stored form", () => {
    const s = { enabled: true, perDay: 4, cooldownDays: 0, platforms: { telegram: false, facebook: true, instagram: true } };
    assert.deepEqual(parseSocialSettings(toStoredSocial(s)), s);
  });
  it("are checked strictly on save", () => {
    const ok = validateSocialSettings({ enabled: true, perDay: 3, cooldownDays: 14, platforms: { telegram: true, facebook: false, instagram: false } });
    assert.equal(ok.ok, true);
    const bad = validateSocialSettings({ enabled: "on", perDay: 0, cooldownDays: 1.5, platforms: { telegram: true } });
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.deepEqual(Object.keys(bad.errors).sort(), ["cooldownDays", "enabled", "perDay", "platforms"]);
  });
});

describe("platformReadiness", () => {
  it("names the missing variables, never values", () => {
    const r = platformReadiness({ TELEGRAM_BOT_TOKEN: "secret-value", META_PAGE_ID: "1", META_PAGE_ACCESS_TOKEN: "x-token" });
    const by = Object.fromEntries(r.map((p) => [p.platform, p]));
    assert.deepEqual(by.telegram.missing, ["TELEGRAM_CHANNEL_ID"]);
    assert.equal(by.facebook.ready, true);
    assert.deepEqual(by.instagram.missing, ["META_IG_USER_ID"]);
    assert.ok(!JSON.stringify(r).includes("secret-value"));
  });
});
