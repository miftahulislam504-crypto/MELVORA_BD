/**
 * Scheduled job (GitHub Actions, at your posting times): picks a product, writes the caption, draws the picture and posts it.
 *   npm run social                       post (only if Admin > Social is switched on)
 *   npm run social:dry                   dry run: writes pictures and captions to out/social-preview, posts nothing, changes nothing
 *   npm run social -- --product=MS-4821  post one chosen product now (code or address name); ignores the daily limit
 */
import { appendFileSync } from "node:fs";
import { parseSocialConfig } from "../../src/lib/social/config";
import type { Env } from "../../src/lib/social/types";
import raw from "../../config/social.json";
import { loadLocalEnv, optionalEnv } from "../lib/env";
import { adminClient } from "../lib/supabase";
import { notifyAdmin } from "../lib/telegram";
import { formatReport, runSocial } from "./pipeline";

loadLocalEnv();

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

async function main() {
  const dry = process.argv.includes("--dry-run");
  const { config, warnings } = parseSocialConfig(raw);
  for (const w of warnings) console.warn(`config/social.json: ${w}`);

  const report = await runSocial(
    { mode: dry ? "dry-run" : "post", productRef: arg("product") || undefined },
    {
      db: adminClient(),
      env: process.env as Env,
      siteUrl: optionalEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000"),
      config,
      notify: notifyAdmin,
      outDir: arg("out") || "out/social-preview",
      log: (line) => console.log(line),
    },
  );

  const markdown = formatReport(report);
  console.log(markdown);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `${markdown}\n`);
  // A post that failed is not a crashed job: the report and the Telegram alert say so. Only a crash fails the run.
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
