import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { envBool, envInt, loadLocalEnv } from "../lib/env";
import { adminClient } from "../lib/supabase";
import { notifyAdmin } from "../lib/telegram";
import * as store from "./db";
import { enrichWithDetail } from "./enrich";
import { shouldDiscontinueMissing } from "./guard";
import { absoluteImageUrl, mirrorImages } from "./images";
import type { NormalizedProduct } from "./normalize";
import { prepareProduct, type PrepareContext, type PreparedProduct, type VariantLabel } from "./prepare";
import { DEFAULT_POLICY, type PricePolicy, type PricingRule } from "./pricing";
import { createAdapter, formatSince, SYNCABLE_SUPPLIERS } from "./adapter";
import type { RawProduct } from "./supplier";

type Mode = "full" | "quick";

function parseArgs(argv: string[]): { mode: Mode; dryRun: boolean; supplierSlug: string } {
  const modeArg = argv.find((a) => a.startsWith("--mode="))?.split("=")[1];
  const supplierArg = argv.find((a) => a.startsWith("--supplier="))?.split("=")[1]?.trim().toLowerCase();
  return { mode: modeArg === "full" ? "full" : "quick", dryRun: argv.includes("--dry-run"), supplierSlug: supplierArg || "mohasagor" };
}

/** Read a config JSON file; keys starting with "_" (help text) are ignored. */
function readConfig<T>(path: string): Record<string, T> {
  if (!existsSync(path)) return {};
  const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, T>;
  return Object.fromEntries(Object.entries(parsed).filter(([k]) => !k.startsWith("_")));
}

/** A short copy of a raw supplier record for the dry-run log: long texts cut, long lists trimmed. */
function shrink(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return value.length > 140 ? `${value.slice(0, 140)}...` : value;
  if (Array.isArray(value)) return value.length > 2 ? [...value.slice(0, 2).map((v) => shrink(v, depth + 1)), `...(+${value.length - 2} more)`] : value.map((v) => shrink(v, depth + 1));
  if (value && typeof value === "object") return depth >= 4 ? "{...}" : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shrink(v, depth + 1)]));
  return value;
}

const top = <K extends string | number>(map: Map<K, number>, n = 25) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
const bump = <K extends string | number>(map: Map<K, number>, key: K) => map.set(key, (map.get(key) ?? 0) + 1);

/** Count per id plus a few example product names, so ids can be matched to names by eye. */
interface Tally {
  count: number;
  examples: string[];
}
function tally(map: Map<number, Tally>, key: number, example: string): void {
  const t = map.get(key) ?? { count: 0, examples: [] };
  t.count++;
  if (t.examples.length < 3 && !t.examples.includes(example)) t.examples.push(example);
  map.set(key, t);
}
const topTally = (map: Map<number, Tally>, n = 40) =>
  [...map.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, n).map(([id, t]) => ({ id, products: t.count, examples: t.examples }));

function readEnvPolicy(): PricePolicy {
  const min = envInt("COMPARE_AT_MIN_PERCENT", DEFAULT_POLICY.compareAtMinPercent);
  const max = envInt("COMPARE_AT_MAX_PERCENT", DEFAULT_POLICY.compareAtMaxPercent);
  return {
    stepDown: envInt("PRICE_STEP_DOWN", DEFAULT_POLICY.stepDown),
    showCompareAt: envBool("SHOW_COMPARE_AT", DEFAULT_POLICY.showCompareAt),
    compareAtMinPercent: Math.min(min, max),
    compareAtMaxPercent: Math.max(min, max),
  };
}

function thumbFor(p: PreparedProduct, images: store.ImageRow[] | undefined, imageBase: string): string | null {
  const first = p.imagePaths[0];
  if (!first) return null;
  const row = images?.find((r) => r.source_url === first);
  if (row?.is_mirrored) return row.thumb_url ?? row.url;
  return absoluteImageUrl(imageBase, first);
}

async function main(): Promise<void> {
  loadLocalEnv();
  const { mode, dryRun, supplierSlug } = parseArgs(process.argv.slice(2));
  const startedAt = Date.now();
  if (!SYNCABLE_SUPPLIERS.includes(supplierSlug)) {
    console.error(`Supplier "${supplierSlug}" cannot be synced yet. Available: ${SYNCABLE_SUPPLIERS.join(", ")}.`);
    process.exitCode = 1;
    return;
  }

  const maxImages = envInt("IMAGE_MAX_PER_PRODUCT", 4);
  const imageBudget = envInt("IMAGE_BUDGET_PER_RUN", 1500);
  const mirrorEnabled = envBool("MIRROR_IMAGES", true);

  const db = dryRun ? null : adminClient();
  let runId: number | null = null;

  try {
    const adapter = createAdapter(supplierSlug); // reads this supplier's keys; a missing one stops the run with a clear message
    const imageBase = adapter.imageBase;
    const categoryNames = readConfig<string>(adapter.categoryConfig);
    const variantLabels = adapter.variantConfig ? readConfig<VariantLabel>(adapter.variantConfig) : {};
    const supplierRow = db ? await store.loadSupplier(db, supplierSlug) : null;
    if (supplierRow && !supplierRow.isActive) {
      console.log(`Supplier "${supplierSlug}" is switched off in the suppliers table (is_active = false). Nothing to do.`);
      return;
    }
    if (db && supplierRow) runId = await store.startRun(db, mode === "full" ? "full" : "stock", supplierRow.id);
    // A quick run of a supplier that supports it asks only for what changed since the last good run (15 minutes of overlap).
    let updatedSince: string | null = null;
    if (db && supplierRow && adapter.incremental && mode === "quick") {
      const last = await store.lastSuccessfulRunStart(db, supplierRow.id);
      if (last) updatedSince = formatSince(new Date(new Date(last).getTime() - 15 * 60_000));
    }
    console.log(`Sync started: supplier=${supplierSlug}, mode=${mode}${dryRun ? " (dry run, nothing is written)" : ""}${updatedSince ? `, only changes since ${updatedSince}` : ""}`);
    const fetched = await adapter.fetchProducts({ updatedSince });
    console.log(`Fetched ${fetched.products.length} products from ${fetched.pagesFetched} page(s), shape=${fetched.shape}, last_page=${fetched.lastPage ?? "not found"}, complete=${fetched.complete}`);

    // Normalize and collect facts about the real response (the docs do not describe every field)
    const productKeys = new Set<string>();
    const statusCounts = new Map<string | number, number>();
    const categoryNamesSeen = new Map<string, number>();
    let withImages = 0;
    let withVariants = 0;
    let inStockCount = 0;
    const seenCategories = new Set<number>();
    const unmappedVariants = new Map<number, Tally>();
    let invalid = 0;
    let stockFieldDetected = false;
    const normalized: NormalizedProduct[] = [];
    const rawById = new Map<number, RawProduct>();
    const feedCategoryNames = new Map<number, string>();
    for (const raw of fetched.products) {
      Object.keys(raw).forEach((k) => productKeys.add(k));
      const n = adapter.normalize(raw);
      if (!n) {
        invalid++;
        continue;
      }
      rawById.set(n.supplierProductId, raw);
      if (n.supplierCategoryId !== null && n.categoryName && !feedCategoryNames.has(n.supplierCategoryId)) feedCategoryNames.set(n.supplierCategoryId, n.categoryName);
      if (n.supplierStatus !== null) bump(statusCounts, n.supplierStatus);
      else if (n.statusText !== null) bump(statusCounts, n.statusText);
      if (n.stockQty !== null || n.stockAvailable !== null) stockFieldDetected = true;
      if (n.categoryName) bump(categoryNamesSeen, n.categoryName);
      if (n.imagePaths.length > 0) withImages++;
      if (n.namedVariants.length > 0 || n.variantIds.length > 0) withVariants++;
      if (n.supplierCategoryId !== null) seenCategories.add(n.supplierCategoryId);
      normalized.push(n);
    }

    const categoryIds = db && supplierRow ? await store.ensureCategories(db, supplierRow.id, seenCategories, categoryNames, adapter.slug === "mohasagor" ? undefined : feedCategoryNames) : new Map<number, number>();
    const rules: Map<number, PricingRule> = db ? await store.loadPricingRules(db) : new Map();
    const ctx: PrepareContext = {
      categoryIds,
      rules,
      variantLabels,
      activeStatuses: adapter.activeStatuses,
      maxImages,
      policy: readEnvPolicy(),
    };
    const listPrepared = normalized.map((n) => prepareProduct(n, ctx));
    // For a supplier with a detail step the hash is built from the list row (plus its updated_at), so we know what changed without a request per product.
    const prepared = adapter.detail ? listPrepared.map((p) => ({ ...p, hash: adapter.detail!.listHash(p.hash, rawById.get(p.supplierProductId) ?? {}) })) : listPrepared;
    inStockCount = prepared.filter((p) => p.row.in_stock).length;
    const noPrice = prepared.filter((p) => p.row.selling_price === null).length;
    prepared.forEach((p) => p.unmappedVariantIds.forEach((id) => tally(unmappedVariants, id, p.row.name)));
    const priceFixedBelowCost = prepared.filter((p) => p.priceFixedBelowCost).length;

    const unmappedCategories = new Map<number, Tally>();
    for (const n of normalized) {
      if (n.supplierCategoryId !== null && !categoryNames[String(n.supplierCategoryId)]) tally(unmappedCategories, n.supplierCategoryId, n.name);
    }

    const stats: Record<string, unknown> = {
      mode,
      shape: fetched.shape,
      lastPage: fetched.lastPage,
      fetchError: fetched.error ?? null,
      invalidSkipped: invalid,
      productKeys: [...productKeys].sort(),
      supplierStatusCounts: top(statusCounts),
      stockFieldDetected,
      unmappedCategories: topTally(unmappedCategories),
      unmappedVariants: topTally(unmappedVariants),
      priceFixedBelowCost,
      categoryNames: top(categoryNamesSeen),
      withImages,
      withVariants,
      inStockCount,
      noPrice,
      updatedSince,
      ...(adapter.diagnostics ? { diagnostics: adapter.diagnostics(fetched.products) } : {}),
    };
    const readable = [
      `Products: ${prepared.length} (skipped invalid: ${invalid}), pages: ${fetched.pagesFetched}, complete: ${fetched.complete}`,
      `Status values: ${top(statusCounts).map(([k, v]) => `${k} x${v}`).join(", ") || "none"}; stock field found: ${stockFieldDetected}`,
      `With images: ${withImages}, with variants: ${withVariants}, in stock: ${inStockCount}, without a price: ${noPrice}, price fixed because it was below cost: ${priceFixedBelowCost}`,
      `Categories in the feed: ${top(categoryNamesSeen).map(([k, v]) => `${k} x${v}`).join(", ") || "none"}`,
      ...(adapter.diagnostics ? [`Checks on the feed: ${JSON.stringify(stats.diagnostics)}`] : []),
      `Categories needing a name:`,
      ...topTally(unmappedCategories).map((c) => `  id ${c.id}${feedCategoryNames.get(c.id) ? ` "${feedCategoryNames.get(c.id)}"` : ""} (${c.products} products) e.g. ${c.examples.join(" | ")}`),
      `Variants needing a label:`,
      ...topTally(unmappedVariants, 15).map((v) => `  id ${v.id} (${v.products} products) e.g. ${v.examples.join(" | ")}`),
    ].join("\n");

    if (!db || runId === null || !supplierRow) {
      const sample = prepared.slice(0, 3).map((p) => ({ id: p.supplierProductId, slug: p.candidateSlug, ...p.row, description_html: p.row.description_html ? "(present)" : null, images: p.imagePaths.length, variants: p.variants.length }));
      let detailSample: unknown = null;
      if (adapter.detail && prepared.length > 0) {
        try {
          const first = prepared[0].supplierProductId;
          const detail = await adapter.detail.fetch(first);
          if (detail) {
            const merged = adapter.normalize(adapter.detail.merge(rawById.get(first) ?? {}, detail));
            detailSample = { productId: first, detailKeys: Object.keys(detail).sort(), raw: shrink(detail), afterMerge: merged ? { images: merged.imagePaths.length, hasDescription: Boolean(merged.descriptionHtml), variants: merged.namedVariants.length } : null };
          } else detailSample = { productId: first, note: "detail request returned nothing (404 or unreadable body)" };
        } catch (e) {
          detailSample = { error: e instanceof Error ? e.message : String(e) };
        }
      }
      console.log(readable);
      console.log(JSON.stringify({ stats, sample, rawListSample: shrink(fetched.products[0] ?? null), detailSample }, null, 2));
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Dry run\n\n\`\`\`\n${readable}\n\`\`\`\n`);
      return;
    }

    // Diff against what is already in the database
    const existing = await store.loadExistingProducts(db, supplierRow.id);
    let toWrite: PreparedProduct[] = [];
    let created = 0;
    let updated = 0;
    let unchanged = 0;
    for (const p of prepared) {
      const ex = existing.get(p.supplierProductId);
      if (!ex) {
        created++;
        toWrite.push(p);
      } else if (ex.hash !== p.hash || ex.isDiscontinued !== p.row.is_discontinued) {
        updated++;
        toWrite.push(p);
      } else unchanged++;
    }

    // Detail step (Dropbazar): the list row has no gallery or description, so new and changed products get one extra request each.
    // The safety rules (nothing already saved is wiped, failed ones are retried next run) live in enrich.ts.
    let detailFetched = 0;
    let detailFailed = 0;
    let detailPending = 0;
    if (adapter.detail && toWrite.length > 0) {
      const enriched = await enrichWithDetail({
        toWrite,
        existingIds: new Set(existing.keys()),
        rawById,
        detail: adapter.detail,
        normalize: adapter.normalize,
        prepare: (n) => prepareProduct(n, ctx),
      });
      toWrite = enriched.kept;
      detailFetched = enriched.fetched;
      detailFailed = enriched.failed;
      detailPending = enriched.pending;
      updated -= enriched.skippedExisting;
    }

    const usedSlugs = await store.loadUsedSlugs(db); // slugs of every supplier, not just this one
    const existingImages = await store.loadImages(db, toWrite.flatMap((p) => existing.get(p.supplierProductId)?.id ?? []));
    const items: store.WriteItem[] = toWrite.map((p) => {
      const ex = existing.get(p.supplierProductId);
      let slug = ex?.slug ?? p.candidateSlug;
      if (!ex) {
        if (usedSlugs.has(slug)) slug = `${slug}-${p.supplierProductId}`;
        while (usedSlugs.has(slug)) slug += "-x";
        usedSlugs.add(slug);
      }
      return { prepared: p, slug, thumbnailUrl: thumbFor(p, ex ? existingImages.get(ex.id) : undefined, imageBase), hideOnCreate: !ex && !adapter.newProductsVisible };
    });

    const idMap = await store.upsertProducts(db, supplierRow.id, items);
    const written = toWrite.flatMap((p) => {
      const productId = idMap.get(p.supplierProductId);
      return productId ? [{ productId, prepared: p }] : [];
    });
    await store.replaceVariants(db, written);
    await store.reconcileImages(db, imageBase, written, existingImages);

    // Products that vanished from the feed (full runs only, and only when the feed looks healthy)
    const seenIds = new Set(prepared.map((p) => p.supplierProductId));
    const knownActive = [...existing.entries()].filter(([, e]) => !e.isDiscontinued);
    const missing = knownActive.filter(([id]) => !seenIds.has(id)).map(([id]) => id);
    const allowHide = shouldDiscontinueMissing({ mode, complete: fetched.complete, seenCount: seenIds.size, knownActiveCount: knownActive.length });
    let discontinued = 0;
    if (allowHide && missing.length > 0) {
      await store.markDiscontinued(db, supplierRow.id, missing);
      discontinued = missing.length;
    }
    const hideBlocked = mode === "full" && !allowHide && missing.length > 0;

    // Mirror a limited number of images per run; the rest continues on the next run
    let mirrored = 0;
    let failedImages = 0;
    if (mirrorEnabled) {
      const pending = await store.loadPendingImages(db, imageBudget);
      const result = await mirrorImages(db, pending);
      mirrored = result.mirrored;
      failedImages = result.failed;
    }
    const pendingLeft = await store.countPendingImages(db);

    const problems: string[] = [];
    if (!fetched.complete) problems.push(`Supplier feed incomplete: ${fetched.error ?? "unknown reason"}`);
    if (hideBlocked) problems.push(`Skipped hiding ${missing.length} missing products because the feed looks incomplete`);
    // A run with unread details is "partial", so the next incremental read starts from an older good run and misses nothing.
    if (detailFailed > 0) problems.push(`Detail not read for ${detailFailed} product(s); changed ones were left as they are, new ones are pending, all retried next run`);
    else if (detailPending > 0) problems.push(`${detailPending} new product(s) are waiting for their detail (over the per-run budget); the next run continues`);
    const status = problems.length > 0 ? "partial" : "success";

    Object.assign(stats, { detailFetched, detailFailed, detailPending, hiddenOnCreate: adapter.newProductsVisible ? 0 : created, created, updated, unchanged, discontinued, imagesMirrored: mirrored, imagesFailed: failedImages, imagesPending: pendingLeft, seconds: Math.round((Date.now() - startedAt) / 1000) });
    await store.finishRun(db, runId, {
      status,
      pages_fetched: fetched.pagesFetched,
      products_seen: prepared.length,
      products_changed: created + updated,
      products_unchanged: unchanged,
      products_hidden: discontinued,
      error: problems.join("; ") || null,
      stats,
    });

    const summary = `MELVORA BD sync (${mode}, ${supplierSlug}) ${status}: seen ${prepared.length}, new ${created}, updated ${updated}, discontinued ${discontinued}, images mirrored ${mirrored}, pending ${pendingLeft}${adapter.detail ? `, details read ${detailFetched}` : ""}${!adapter.newProductsVisible && created > 0 ? `, ${created} new created hidden` : ""}.${problems.length ? ` ${problems.join("; ")}` : ""}`;
    console.log(summary);
    console.log(readable);
    console.log(JSON.stringify(stats, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${summary}\n\n\`\`\`\n${readable}\n\`\`\`\n\n\`\`\`json\n${JSON.stringify(stats, null, 2)}\n\`\`\`\n`);
    if (status !== "success" || mode === "full") await notifyAdmin(summary);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Sync failed: ${message}`);
    if (db && runId !== null) await store.finishRun(db, runId, { status: "failed", error: message }).catch(() => undefined);
    await notifyAdmin(`MELVORA BD sync (${mode}, ${supplierSlug}) FAILED: ${message}. Existing catalog data was kept.`);
    process.exitCode = 1;
  }
}

void main();
