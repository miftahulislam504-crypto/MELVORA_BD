/**
 * Launch check: npm run launch:check -- [site address] [--launch] [--local] [--expect-indexable]
 *
 *  - Reads your settings (config/policies.json and the environment) and says what is not ready.
 *  - Opens the live site and checks the pages and headers the way a security scanner and Lighthouse's basic audits would.
 *
 * The site address defaults to NEXT_PUBLIC_SITE_URL. --launch makes missing launch items failures. --local allows http://localhost.
 * --expect-indexable says the site is meant to be visible to search engines (default: NEXT_PUBLIC_SITE_INDEXABLE=true).
 * Nothing here changes any data: it only reads pages. Exit code 1 when something fails.
 */
import { policyConfig, POLICY_PAGES } from "../../src/lib/policies";
import { loadLocalEnv } from "../lib/env";
import { checkHeaders, checkHtml, type Issue } from "./page-checks";
import { readinessIssues } from "./readiness";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);

interface Fetched {
  status: number;
  text: string;
  headers: Headers;
}

async function get(base: string, path: string): Promise<Fetched | { error: string }> {
  try {
    const response = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(25_000), headers: { "User-Agent": "mix-shop-launch-check/1" } });
    return { status: response.status, text: await response.text(), headers: response.headers };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "request failed" };
  }
}

async function main() {
  loadLocalEnv();
  const launch = flag("launch");
  const local = flag("local");
  const expectIndexable = flag("expect-indexable") || process.env.NEXT_PUBLIC_SITE_INDEXABLE === "true";
  const base = (args.find((a) => !a.startsWith("--")) ?? process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const https = base.startsWith("https://");

  const issues: Issue[] = readinessIssues({ policy: policyConfig, env: process.env, launch });
  let checked = 0;
  const seenHeaderMessages = new Set<string>();

  if (!base) {
    issues.push({ level: "fail", where: "site", message: "no site address: pass it as the first argument or set NEXT_PUBLIC_SITE_URL" });
  } else if (!https && !local) {
    issues.push({ level: "fail", where: "site", message: `${base} is not https (use --local only for a copy on your own computer)` });
  } else {
    const page = async (path: string, options: { expect?: number; utility?: boolean } = {}): Promise<Fetched | null> => {
      const result = await get(base, path);
      checked++;
      if ("error" in result) {
        issues.push({ level: "fail", where: path, message: `could not load the page: ${result.error}` });
        return null;
      }
      const expected = options.expect ?? 200;
      if (result.status !== expected) {
        issues.push({ level: "fail", where: path, message: `answered HTTP ${result.status}, expected ${expected}` });
        return result;
      }
      issues.push(...checkHtml(result.text, { path, expectIndexable, utility: options.utility }));
      for (const issue of checkHeaders(result.headers, path, { https })) {
        if (!seenHeaderMessages.has(issue.message)) {
          seenHeaderMessages.add(issue.message);
          issues.push(issue);
        }
      }
      return result;
    };

    const home = await page("/");
    const shop = await page("/shop");
    for (const path of ["/cart", "/checkout", "/track", "/account"]) await page(path, { utility: true });
    for (const policy of POLICY_PAGES) {
      const result = await page(policy.href);
      if (result && launch && result.text.includes("Contact details will be added here")) issues.push({ level: "fail", where: policy.href, message: "the page still says contact details will be added" });
    }
    await page("/this-page-does-not-exist-launch-check", { expect: 404, utility: true });

    // A category and a product, found from the pages themselves.
    const links = `${home?.text ?? ""}${shop?.text ?? ""}`;
    const category = /href="(\/category\/[a-z0-9-]+)"/.exec(links)?.[1];
    const product = /href="(\/product\/[a-z0-9-]+)"/.exec(links)?.[1];
    if (category) await page(category);
    else issues.push({ level: "warn", where: "site", message: "no category link found on the home page or shop page: category pages were not checked" });
    if (product) await page(product);
    else issues.push({ level: "warn", where: "site", message: "no product link found: product pages were not checked (has the supplier sync run?)" });

    if (home && !POLICY_PAGES.every((p) => home.text.includes(`href="${p.href}"`))) issues.push({ level: "fail", where: "/", message: "the footer does not link to all five policy pages" });

    // robots.txt and sitemap.xml must match the indexing switch.
    const robots = await get(base, "/robots.txt");
    if ("error" in robots || robots.status !== 200) issues.push({ level: "fail", where: "/robots.txt", message: "not available" });
    else if (expectIndexable) {
      if (/^Disallow:\s*\/\s*$/im.test(robots.text)) issues.push({ level: "fail", where: "/robots.txt", message: "blocks the whole site but the site is meant to be indexed" });
      if (!/^Sitemap:/im.test(robots.text)) issues.push({ level: "fail", where: "/robots.txt", message: "has no Sitemap line" });
    } else if (!/^Disallow:\s*\/\s*$/im.test(robots.text)) issues.push({ level: "fail", where: "/robots.txt", message: "does not block the site, but indexing is not switched on" });

    const sitemap = await get(base, "/sitemap.xml");
    if ("error" in sitemap || sitemap.status !== 200) issues.push({ level: "fail", where: "/sitemap.xml", message: "not available" });
    else {
      const urls = (sitemap.text.match(/<loc>/g) ?? []).length;
      if (expectIndexable && urls < 8) issues.push({ level: "fail", where: "/sitemap.xml", message: `lists only ${urls} addresses (expected the home page, shop, five policies, categories and products)` });
      if (expectIndexable && !sitemap.text.includes("/privacy")) issues.push({ level: "fail", where: "/sitemap.xml", message: "does not list the policy pages" });
      if (!expectIndexable && urls > 0) issues.push({ level: "fail", where: "/sitemap.xml", message: `lists ${urls} addresses but indexing is not switched on` });
    }

    // Health must work and must not describe the setup to strangers.
    const health = await get(base, "/api/health");
    if ("error" in health) issues.push({ level: "fail", where: "/api/health", message: health.error });
    else {
      try {
        const body = JSON.parse(health.text) as Record<string, unknown>;
        if (health.status !== 200 || body.ok !== true || body.database !== true) issues.push({ level: "fail", where: "/api/health", message: `not healthy (HTTP ${health.status}): ${health.text.slice(0, 120)}` });
        if ("integrations" in body || "lastSync" in body) issues.push({ level: "fail", where: "/api/health", message: "shows integration details to anyone (they should need HEALTH_TOKEN)" });
      } catch {
        issues.push({ level: "fail", where: "/api/health", message: "did not return JSON" });
      }
    }

    // Admin data must not be readable without signing in.
    for (const path of ["/api/admin/orders", "/api/admin/dashboard", "/api/admin/settings"]) {
      const result = await get(base, path);
      checked++;
      if ("error" in result) issues.push({ level: "fail", where: path, message: result.error });
      else if (result.status !== 401 && result.status !== 403) issues.push({ level: "fail", where: path, message: `answered HTTP ${result.status} without signing in (expected 401)` });
    }
  }

  const fails = issues.filter((i) => i.level === "fail");
  const warns = issues.filter((i) => i.level === "warn");
  const line = (i: Issue) => `  ${i.where}: ${i.message}`;
  if (fails.length) console.log(`\nFAILED (${fails.length})\n${fails.map(line).join("\n")}`);
  if (warns.length) console.log(`\nWarnings (${warns.length})\n${warns.map(line).join("\n")}`);
  console.log(`\n${base || "(no site)"}: ${checked} pages and endpoints checked, ${fails.length} failed, ${warns.length} warnings. Mode: ${launch ? "launch" : "normal"}, ${expectIndexable ? "indexable" : "hidden from search engines"}.`);
  process.exit(fails.length ? 1 : 0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
