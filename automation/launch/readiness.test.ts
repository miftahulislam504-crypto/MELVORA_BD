import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_POLICY, readPolicyConfig } from "../../src/lib/policies";
import { readinessIssues } from "./readiness";

const ready = readPolicyConfig({ confirmedByOwner: true, contact: { phone: "01711111111" } });
const env = { NEXT_PUBLIC_SITE_URL: "https://shop.example", NEXT_PUBLIC_SITE_INDEXABLE: "true", NEXT_PUBLIC_META_PIXEL_ID: "12345678", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_ADMIN_CHAT_ID: "1", HEALTH_TOKEN: "x".repeat(20) };
const text = (issues: ReturnType<typeof readinessIssues>, level: string) => issues.filter((i) => i.level === level).map((i) => i.message).join("\n");

test("everything set up: no issues", () => assert.deepEqual(readinessIssues({ policy: ready, env, launch: true }), []));

test("before launch, missing launch items are warnings; with --launch they fail", () => {
  const before = readinessIssues({ policy: DEFAULT_POLICY, env: {}, launch: false });
  assert.equal(before.filter((i) => i.level === "fail").length, 0);
  assert.match(text(before, "warn"), /confirmed the policy wording/);
  assert.match(text(before, "warn"), /no contact detail/);
  assert.match(text(before, "warn"), /NEXT_PUBLIC_SITE_URL is not set/);
  const strict = readinessIssues({ policy: DEFAULT_POLICY, env: {}, launch: true });
  assert.match(text(strict, "fail"), /confirmed the policy wording/);
  assert.match(text(strict, "fail"), /no contact detail/);
  assert.match(text(strict, "fail"), /NEXT_PUBLIC_SITE_URL is not set/);
});

test("an indexable site with unconfirmed policies always fails", () => {
  const fails = text(readinessIssues({ policy: DEFAULT_POLICY, env: { ...env }, launch: false }), "fail");
  assert.match(fails, /confirmed the policy wording/);
  assert.match(fails, /no contact detail/);
});

test("the site address must be the public https address", () => {
  for (const url of ["http://shop.example", "https://localhost:3000", "https://127.0.0.1"]) assert.match(text(readinessIssues({ policy: ready, env: { ...env, NEXT_PUBLIC_SITE_URL: url }, launch: true }), "fail"), /public https address/, url);
});

test("a launch run reminds you when indexing is not switched on", () => {
  assert.match(text(readinessIssues({ policy: ready, env: { ...env, NEXT_PUBLIC_SITE_INDEXABLE: undefined }, launch: true }), "warn"), /hidden from Google/);
});

test("optional extras only warn", () => {
  const issues = readinessIssues({ policy: ready, env: { NEXT_PUBLIC_SITE_URL: "https://shop.example", NEXT_PUBLIC_SITE_INDEXABLE: "true" }, launch: true });
  assert.equal(issues.filter((i) => i.level === "fail").length, 0);
  const warns = text(issues, "warn");
  for (const part of ["no analytics", "Telegram is not configured", "HEALTH_TOKEN"]) assert.ok(warns.includes(part), part);
});
