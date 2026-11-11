import { appendFileSync } from "node:fs";
import { defaultAiConfig } from "../../src/lib/ai/config";
import { callProvider } from "../../src/lib/ai/providers";
import { runAi } from "../../src/lib/ai/router";
import { captionTask, classifyTask } from "../../src/lib/ai/tasks";
import type { Env } from "../../src/lib/ai/types";
import { loadLocalEnv } from "../lib/env";

/**
 * Tries every provider in config/ai-providers.json with one tiny question, then runs the real caption and comment jobs through
 * the router. Writes nothing to the database. Run it from GitHub Actions ("AI providers check") after adding or changing keys,
 * and read the Summary page. On your own machine: npm run ai:check
 */

loadLocalEnv();
const env = process.env as Env;
const config = defaultAiConfig();
const lines: string[] = [];
const out = (line = "") => {
  console.log(line);
  lines.push(line);
};
const cell = (text: string) => text.replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 160);

async function main() {
  out("## AI providers check");
  out();
  out("| Provider | Model | Result | Time | Detail |");
  out("|---|---|---|---|---|");
  let working = 0;
  for (const p of config.providers) {
    const missing = p.keyEnv.filter((name) => !env[name]);
    if (!p.enabled) {
      out(`| ${p.id} | ${cell(p.model)} | switched off | | enabled is false in config |`);
      continue;
    }
    if (missing.length > 0) {
      out(`| ${p.id} | ${cell(p.model)} | no key | | missing secret: ${missing.join(", ")} |`);
      continue;
    }
    const started = Date.now();
    try {
      const text = await callProvider(
        p,
        { system: "You are a friendly shop assistant. Reply in Bengali only.", user: "Say hello to a customer in one short sentence.", json: false, maxTokens: 200, temperature: 0.3, timeoutMs: p.timeoutMs },
        env,
        (url, init) => fetch(url, init),
      );
      working++;
      out(`| ${p.id} | ${cell(p.model)} | works | ${((Date.now() - started) / 1000).toFixed(1)} s | ${cell(text)} |`);
    } catch (error) {
      const kind = (error as { kind?: string }).kind ?? "error";
      let message = error instanceof Error ? error.message : String(error);
      for (const name of p.keyEnv) if (env[name] && env[name]!.length >= 6) message = message.split(env[name]!).join("***");
      out(`| ${p.id} | ${cell(p.model)} | FAILED (${kind}) | ${((Date.now() - started) / 1000).toFixed(1)} s | ${cell(message)} |`);
    }
  }
  out();
  out(working === 0 ? "No provider answered, so every job would use the plain template. Check the secrets and models above." : `${working} of ${config.providers.length} providers answered.`);

  out();
  out("### A caption through the router");
  const caption = await runAi(captionTask, { name: "Men's Cotton Polo Shirt", description: "Soft cotton polo shirt for everyday wear. Sizes M, L, XL.", price: 549, productCode: "MS-4821" });
  out(`Answered by: **${caption.source === "provider" ? `${caption.provider} (${caption.model})` : caption.source}** in ${(caption.latencyMs / 1000).toFixed(1)} s`);
  out();
  out(`> ${caption.ok ? cell(caption.text.replace(/\n+/g, " / ")) : `no usable answer: ${caption.error}`}`);
  for (const a of caption.attempts.filter((x) => !x.ok)) out(`- ${a.provider}: ${a.kind}${a.detail ? ` (${cell(a.detail)})` : ""}`);

  out();
  out("### Comment sorting through the router");
  for (const text of ["দাম কত?", "Eta ki available ache?", "ভুয়া পেজ, টাকা ফেরত চাই"]) {
    const r = await runAi<{ text: string }, { category: string }>(classifyTask, { text });
    out(`- "${text}" -> **${r.value?.category ?? "no answer"}** (${r.source === "provider" ? r.provider : r.source})`);
  }
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `${lines.join("\n")}\n`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
