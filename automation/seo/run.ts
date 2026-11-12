/**
 * Scheduled job (GitHub Actions "Product content"): writes the shop's own English title and English + Bengali description
 * for products that have none yet, or whose supplier text changed.
 *   npm run seo:content                      write content for up to 30 products
 *   npm run seo:content:dry                  dry run: shows what it would write, saves nothing
 *   npm run seo:content -- --limit=100       more products in one run
 *   npm run seo:content -- --product=MS-4821 one product (code or address name), even if it already has content
 *   npm run seo:content -- --retry-failed    try products that failed three times again
 */
import { appendFileSync } from "node:fs";
import { defaultAiConfig } from "../../src/lib/ai/config";
import { productContentTask, type ProductContent, type ProductContentInput } from "../../src/lib/ai/product-content";
import { runAi } from "../../src/lib/ai/router";
import { supabaseDeps } from "../../src/lib/ai/store";
import type { AiConfig } from "../../src/lib/ai/types";
import { envInt, loadLocalEnv } from "../lib/env";
import { adminClient } from "../lib/supabase";
import { loadProductImage } from "./image";
import { formatSeoReport, runSeoContent } from "./pipeline";
import { supabaseSeoStore } from "./store";

loadLocalEnv();

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

/** Writing two descriptions takes longer than a caption, so every provider gets more time than in the shared config. */
function seoAiConfig(): AiConfig {
  const base = defaultAiConfig();
  return { ...base, budgetMs: 150_000, providers: base.providers.map((p) => ({ ...p, timeoutMs: Math.max(p.timeoutMs, 45_000) })) };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const limit = Math.min(200, Math.max(1, Number.parseInt(arg("limit") ?? "", 10) || envInt("SEO_BATCH", 30)));
  const delayMs = Math.max(0, Number.parseInt(arg("delay") ?? "", 10) || envInt("SEO_DELAY_MS", 5000));
  const db = adminClient();
  const config = seoAiConfig();

  const report = await runSeoContent(
    { limit, delayMs, dryRun, product: arg("product") || undefined, retryFailed: process.argv.includes("--retry-failed"), maxConsecutiveFailures: 3 },
    {
      store: supabaseSeoStore(db),
      ai: (input: ProductContentInput) => runAi<ProductContentInput, ProductContent>(productContentTask, input, dryRun ? { config } : { ...supabaseDeps(db), config }),
      loadImage: (url) => loadProductImage(url),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      log: (line) => console.log(line),
    },
  );

  const markdown = formatSeoReport(report);
  console.log(markdown);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `${markdown}\n`);
  // Nothing written because the AI could not be reached (missing key, limits, outage) is shown as a failed run so you notice.
  if (report.aiUnavailable && report.written === 0) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
