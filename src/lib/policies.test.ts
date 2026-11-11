import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import rawConfig from "../../config/policies.json";
import { contactLines, DEFAULT_POLICY, hasContact, policyConfig, POLICY_PAGES, readPolicyConfig, RETENTION } from "./policies";

test("the shipped config file is read without anything being replaced by a default", () => {
  // It must keep passing after the owner fills in contact details and confirms the wording, so it checks shape, not values.
  assert.deepEqual(readPolicyConfig(rawConfig), policyConfig);
  assert.equal(typeof policyConfig.confirmedByOwner, "boolean");
  assert.match(policyConfig.lastUpdated, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(policyConfig.delivery.insideDhaka, String(rawConfig.delivery.insideDhaka).trim());
  assert.equal(policyConfig.returns.windowDays, rawConfig.returns.windowDays);
  assert.equal(policyConfig.returns.refundDays, rawConfig.returns.refundDays);
  assert.equal(policyConfig.returns.changeOfMind, rawConfig.returns.changeOfMind);
  for (const key of ["phone", "whatsapp", "email", "facebookUrl", "address"] as const) {
    const given = String((rawConfig.contact as Record<string, string>)[key] ?? "").trim();
    assert.ok(given === "" || policyConfig.contact[key] === given, `contact.${key} in config/policies.json is not valid and would be dropped: "${given}"`);
  }
  assert.equal(hasContact(), contactLines().length > 0);
});

test("a fresh config starts unconfirmed with no contact details (the defaults)", () => {
  assert.equal(DEFAULT_POLICY.confirmedByOwner, false);
  assert.equal(hasContact(DEFAULT_POLICY.contact), false);
  assert.equal(DEFAULT_POLICY.returns.windowDays, 3);
  assert.equal(DEFAULT_POLICY.returns.refundDays, 7);
});

test("anything missing or invalid falls back to the defaults", () => {
  for (const bad of [null, undefined, "x", 5, [], {}]) assert.deepEqual(readPolicyConfig(bad), DEFAULT_POLICY, JSON.stringify(bad));
  const config = readPolicyConfig({ returns: { windowDays: 0, refundDays: 99, changeOfMind: "yes" }, delivery: { insideDhaka: "", outsideDhaka: 5, unreachableAttempts: 2.5 }, lastUpdated: "2026-13-45" });
  assert.deepEqual(config.returns, DEFAULT_POLICY.returns);
  assert.deepEqual(config.delivery, DEFAULT_POLICY.delivery);
  assert.equal(config.lastUpdated, DEFAULT_POLICY.lastUpdated);
  assert.equal(config.confirmedByOwner, false);
});

test("valid values are kept and only a real true confirms", () => {
  const config = readPolicyConfig({ confirmedByOwner: true, lastUpdated: "2027-01-05", returns: { windowDays: 7, refundDays: 10, changeOfMind: true }, delivery: { insideDhaka: "1 to 2 days", outsideDhaka: "2 to 4 days", unreachableAttempts: 2 } });
  assert.equal(config.confirmedByOwner, true);
  assert.equal(config.lastUpdated, "2027-01-05");
  assert.deepEqual(config.returns, { windowDays: 7, refundDays: 10, changeOfMind: true });
  assert.equal(config.delivery.unreachableAttempts, 2);
  assert.equal(readPolicyConfig({ confirmedByOwner: "true" }).confirmedByOwner, false);
});

test("contact details are checked and turned into links, empty ones left out", () => {
  const contact = { phone: "+880 1711-111111", whatsapp: "01711111111", email: "shop@example.com", facebookUrl: "https://facebook.com/mixshopbd", address: "Dhaka" };
  const lines = contactLines(readPolicyConfig({ contact }).contact);
  assert.deepEqual(lines.map((l) => l.label), ["Phone", "WhatsApp", "Email", "Facebook Page", "Address"]);
  assert.equal(lines[0].href, "tel:+8801711-111111".replace("-", ""));
  assert.equal(lines[1].href, "https://wa.me/01711111111");
  assert.equal(lines[2].href, "mailto:shop@example.com");
  assert.equal(lines[3].value, "facebook.com/mixshopbd");
  assert.equal(lines[4].href, null);
  const bad = readPolicyConfig({ contact: { phone: "call me", whatsapp: "x", email: "not an email", facebookUrl: "http://facebook.com/x", address: "" } }).contact;
  assert.deepEqual(bad, { phone: "", whatsapp: "", email: "", facebookUrl: "", address: "" });
  assert.equal(hasContact(bad), false);
  assert.equal(readPolicyConfig({ contact: { facebookUrl: "javascript:alert(1)" } }).contact.facebookUrl, "");
});

test("the five policy pages are listed and each has a page file", () => {
  assert.deepEqual(POLICY_PAGES.map((p) => p.href).sort(), ["/delivery", "/privacy", "/refund", "/returns", "/terms"]);
  for (const page of POLICY_PAGES) assert.ok(readFileSync(join(__dirname, "..", "app", page.href, "page.tsx"), "utf8").includes("PolicyPage"), page.href);
});

test("the retention the Privacy Policy states matches what the database really deletes", () => {
  const sql = readFileSync(join(__dirname, "..", "..", "supabase", "migrations", "0009_hardening.sql"), "utf8");
  assert.ok(sql.includes(`delete from ai_runs where created_at < now() - interval '${RETENTION.aiLogDays} days'`));
  assert.ok(sql.includes(`delete from rate_limits where window_start < now() - interval '${RETENTION.rateLimitHours / 24} day'`));
  const bot = readFileSync(join(__dirname, "..", "..", "automation", "bot", "run.ts"), "utf8");
  assert.ok(bot.includes("RETENTION.botDays"), "automation/bot/run.ts must take its default from RETENTION.botDays");
});
