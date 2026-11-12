import type { AiResult } from "../../src/lib/ai/router";
import { cleanProductContent, type ProductContent, type ProductContentInput } from "../../src/lib/ai/product-content";
import type { ImagePart } from "../../src/lib/ai/types";
import { stripTags } from "../../src/lib/format";

/**
 * Writes the shop's own English and Bengali title and description for products that have none (or whose supplier text changed).
 * One product at a time, politely slow (free AI plans have per-minute limits), and it stops early when the AI is not reachable.
 */

export interface SeoCandidate {
  id: string;
  slug: string;
  name: string;
  product_code: string | null;
  description_html: string | null;
  thumbnail_url: string | null;
  category_name: string | null;
  /** md5 of the supplier name + description, made by the database. Saved with the content so a change is noticed. */
  source_hash: string;
  seo_attempts: number;
  seo_failed_hash: string | null;
}

export interface SeoStore {
  candidates(limit: number, product?: string): Promise<SeoCandidate[]>;
  saveContent(id: string, content: ProductContent, meta: { hash: string; provider: string }): Promise<void>;
  markFailed(candidate: SeoCandidate, error: string): Promise<void>;
  /** Let products that failed 3 times be tried again. */
  resetFailures(): Promise<void>;
}

export interface SeoOptions {
  limit: number;
  /** Pause between products, in milliseconds. */
  delayMs: number;
  dryRun: boolean;
  /** One product by address name or code, even if it already has content. */
  product?: string;
  retryFailed: boolean;
  /** Stop after this many products in a row get no answer. */
  maxConsecutiveFailures: number;
}

export interface SeoDeps {
  store: SeoStore;
  ai: (input: ProductContentInput) => Promise<AiResult<ProductContent>>;
  loadImage: (url: string | null) => Promise<ImagePart | null>;
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
}

export interface SeoItemResult {
  slug: string;
  status: "written" | "failed" | "unavailable";
  title?: string;
  provider?: string;
  usedImage?: boolean;
  error?: string;
  content?: ProductContent;
}

export interface SeoReport {
  dryRun: boolean;
  found: number;
  written: number;
  failed: number;
  /** The AI could not be reached (no key, rate limits, outage): the run stopped early and no product was blamed. */
  aiUnavailable: boolean;
  results: SeoItemResult[];
}

/** Provider trouble says nothing about the product, so it is not counted against it. */
const PROVIDER_TROUBLE = new Set(["rate_limit", "timeout", "network", "server", "auth", "config", "quota", "circuit_open"]);

export function aiWasUnavailable(result: Pick<AiResult<unknown>, "attempts">): boolean {
  return result.attempts.every((a) => a.ok || (a.kind !== undefined && PROVIDER_TROUBLE.has(a.kind)));
}

const describe = (result: AiResult<unknown>): string => {
  const last = [...result.attempts].reverse().find((a) => !a.ok);
  return (last ? `${last.provider}: ${last.detail ?? last.kind}` : (result.error ?? "no answer")).slice(0, 300);
};

export async function runSeoContent(opts: SeoOptions, deps: SeoDeps): Promise<SeoReport> {
  const report: SeoReport = { dryRun: opts.dryRun, found: 0, written: 0, failed: 0, aiUnavailable: false, results: [] };
  if (opts.retryFailed && !opts.dryRun) await deps.store.resetFailures();
  const items = await deps.store.candidates(opts.limit, opts.product);
  report.found = items.length;
  deps.log(`${items.length} product${items.length === 1 ? "" : "s"} to write${opts.dryRun ? " (dry run: nothing is saved)" : ""}`);

  let inARow = 0;
  for (let n = 0; n < items.length; n++) {
    const item = items[n];
    const image = await deps.loadImage(item.thumbnail_url).catch(() => null);
    const input: ProductContentInput = {
      name: item.name,
      description: stripTags(item.description_html).slice(0, 4000),
      categoryName: item.category_name,
      productCode: item.product_code,
      images: image ? [image] : [],
    };
    const result = await deps.ai(input);

    if (result.ok && result.source === "provider" && result.value) {
      const content = cleanProductContent(result.value);
      const provider = `${result.provider}/${result.model}`;
      if (!opts.dryRun) await deps.store.saveContent(item.id, content, { hash: item.source_hash, provider });
      report.written++;
      inARow = 0;
      report.results.push({ slug: item.slug, status: "written", title: content.title, provider, usedImage: Boolean(image), content });
      deps.log(`ok   ${item.slug} -> ${content.title} (${provider})`);
    } else if (aiWasUnavailable(result)) {
      inARow++;
      report.results.push({ slug: item.slug, status: "unavailable", error: describe(result) });
      deps.log(`wait ${item.slug}: AI not available (${describe(result)})`);
      if (inARow >= opts.maxConsecutiveFailures) {
        report.aiUnavailable = true;
        deps.log("The AI did not answer several times in a row. Stopping; the next run continues.");
        break;
      }
    } else {
      inARow = 0;
      report.failed++;
      const error = describe(result);
      if (!opts.dryRun) await deps.store.markFailed(item, error);
      report.results.push({ slug: item.slug, status: "failed", error });
      deps.log(`fail ${item.slug}: ${error}`);
    }
    if (n < items.length - 1) await deps.sleep(opts.delayMs);
  }
  return report;
}

export function formatSeoReport(report: SeoReport): string {
  const lines = [
    `## Product content${report.dryRun ? " (dry run)" : ""}`,
    "",
    `Found ${report.found}, written ${report.written}, no good answer ${report.failed}${report.aiUnavailable ? ", stopped early because the AI could not be reached" : ""}.`,
  ];
  for (const r of report.results) {
    if (r.status === "written" && r.content) {
      lines.push("", `### ${r.content.title}`, `\`${r.slug}\` via ${r.provider}${r.usedImage ? ", photo sent" : ", text only"}`, "", r.content.meta_description, "", r.content.description_en, "", r.content.description_bn);
    } else {
      lines.push("", `- \`${r.slug}\`: ${r.status === "failed" ? "no usable answer" : "AI not available"} (${r.error ?? ""})`);
    }
  }
  return lines.join("\n");
}
