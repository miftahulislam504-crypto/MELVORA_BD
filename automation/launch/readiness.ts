/** Is the shop ready to go public? Checks of settings that can be read without the live site. Pure: easy to test. */
import type { PolicyConfig } from "../../src/lib/policies";
import { hasContact } from "../../src/lib/policies";
import type { Issue } from "./page-checks";

export interface ReadinessInput {
  policy: PolicyConfig;
  env: Record<string, string | undefined>;
  /** "I am about to open the shop": missing launch items are failures instead of warnings. */
  launch: boolean;
}

const set = (v: string | undefined) => Boolean(v && v.trim());

export function readinessIssues({ policy, env, launch }: ReadinessInput): Issue[] {
  const issues: Issue[] = [];
  const add = (level: Issue["level"], message: string) => issues.push({ level, where: "settings", message });
  const indexable = env.NEXT_PUBLIC_SITE_INDEXABLE === "true";
  const must = launch ? "fail" : "warn";

  if (!policy.confirmedByOwner) add(indexable ? "fail" : must, "config/policies.json: you have not confirmed the policy wording yet (set confirmedByOwner to true after reading the five policy pages)");
  if (!hasContact(policy.contact)) add(indexable ? "fail" : must, "config/policies.json: no contact detail is filled in, so customers have no way to reach you from the policy pages");

  const site = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!site) add(must, "NEXT_PUBLIC_SITE_URL is not set");
  else if (!/^https:\/\//i.test(site) || /localhost|127\.0\.0\.1/.test(site)) add(must, `NEXT_PUBLIC_SITE_URL is ${site}: it must be the public https address`);

  if (launch && !indexable) add("warn", "NEXT_PUBLIC_SITE_INDEXABLE is not true here: the site stays hidden from Google until you set it as a Build variable in Cloudflare and redeploy");
  if (!indexable && !launch) add("warn", "the site is still hidden from search engines (NEXT_PUBLIC_SITE_INDEXABLE is not true)");

  if (!set(env.NEXT_PUBLIC_META_PIXEL_ID) && !set(env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN)) add("warn", "no analytics is configured (NEXT_PUBLIC_META_PIXEL_ID or NEXT_PUBLIC_CF_ANALYTICS_TOKEN)");
  if (!set(env.TELEGRAM_BOT_TOKEN) || !set(env.TELEGRAM_ADMIN_CHAT_ID)) add("warn", "Telegram is not configured here: order, uptime and backup alerts need TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID");
  if ((env.HEALTH_TOKEN ?? "").length < 16) add("warn", "HEALTH_TOKEN is not set (16+ characters): /api/health will only show ok and database, not the integration details");
  return issues;
}
