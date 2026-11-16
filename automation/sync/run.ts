import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { envBool, envInt, loadLocalEnv } from "../lib/env";
import { adminClient } from "../lib/supabase";
import { notifyAdmin } from "../lib/telegram";
import * as store from "./db";
import { shouldDiscontinueMissing } from "./guard";
import { absoluteImageUrl, mirrorImages } from "./images";
import { createAdapter, isSupplierCode, SUPPLIER_CODES, type SupplierAdapter, type SupplierCode } from "./adapter";
import { feedCategoryNames } from "./dropbazar";
import { describeGroups, groupSimilar } from "./group";
import { prepareProduct, withGroupKey, type PrepareContext, type PreparedProduct, type VariantLabel } from "./prepare";
import { DEFAULT_POLICY, type PricePolicy, type PricingRule } from "./pricing";

type Mode = "full" | "quick";

function parseArgs(argv: string[]): { mode: Mode; dryRun: boolean; supplier: SupplierCode } {
  const modeArg = argv.find((a) => a.startsWith("--mode="))?.split("=")[1];
  const supplierArg = argv.find((a) => a.startsWith("--supplier="))?.split("=")[1];
  if (supplierArg !== undefined && !isSupplierCode(supplierArg)) throw new Error(`Unknown supplier "${supplierArg}". Use one of: ${SUPPLIER_CODES.join(", ")}`);
  return { mode: modeArg === "full" ? "full" : "quick", dryRun: argv.includes("--dry-run"), supplier: isSupplierCode(supplierArg) ? supplierArg : "mohasagor" };
}

/** Read a config JSON file; keys starting with "_" (help text) are ignored. */
function readConfig<T>(path: string): Record<string, T> {
  if (!existsSync(path)) return {};
  const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, T>;
  return Object.fromEntries(Object.entries(parsed).filter(([k]) => !k.startsWith("_")));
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
  const { mode, dryRun, supplier: supplierCode } = parseArgs(process.argv.slice(2));
  const startedAt = Date.now();

  let adapter: SupplierAdapter;
  try {
    adapter = createAdapter(supplierCode);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }
  const imageBase = adapter.imageBase;
  const maxImages = envInt("IMAGE_MAX_PER_PRODUCT", 4);
  const imageBudget = envInt("IMAGE_BUDGET_PER_RUN", 1500);
  const mirrorEnabled = envBool("MIRROR_IMAGES", true);
  const categoryNames = readConfig<string>(adapter.categoryConfigPath);
  const variantLabels = adapter.variantConfigPath ? readConfig<VariantLabel>(adapter.variantConfigPath) : {};
  const label = `${adapter.name} sync`;

  const db = dryRun ? null : adminClient();
  const runId = db ? await store.startRun(db, mode === "full" ? "full" : "stock", adapter.id) : null;

  try {
    console.log(`${label} started: mode=${mode}${dryRun ? " (dry run, nothing is written)" : ""}`);
    const fetched = await adapter.fetchAll();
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
    const normalized = [];
    for (const raw of fetched.products) {
      Object.keys(raw).forEach((k) => productKeys.add(k));
      const first = adapter.normalize(raw);
      if (!first) {
        invalid++;
        continue;
      }
      const n = adapter.chooseCategory ? adapter.chooseCategory(first, categoryNames) : first;
      if (n.supplierStatus !== null) bump(statusCounts, n.supplierStatus);
      else if (n.statusText !== null) bump(statusCounts, n.statusText);
      if (n.stockQty !== null || n.stockAvailable !== null) stockFieldDetected = true;
      if (n.categoryName) bump(categoryNamesSeen, n.categoryName);
      if (n.imagePaths.length > 0) withImages++;
      if (n.namedVariants.length > 0 || n.variantIds.length > 0) withVariants++;
      if (n.supplierCategoryId !== null) seenCategories.add(n.supplierCategoryId);
      normalized.push(n);
    }

    const categoryIds = db ? await store.ensureCategories(db, adapter.id, seenCategories, categoryNames, feedCategoryNames(normalized)) : new Map<number, number>();
    const rules: Map<number, PricingRule> = db ? await store.loadPricingRules(db) : new Map();
    const ctx: PrepareContext = {
      categoryIds,
      rules,
      variantLabels,
      activeStatuses: adapter.activeStatuses,
      maxImages,
      policy: readEnvPolicy(),
      slugTag: adapter.slugTag,
      pricingMode: adapter.pricingMode,
    };
    let prepared = normalized.map((n) => prepareProduct(n, ctx));

    // Look-alike products (near-identical name, same price, same category) get one group key. Only for suppliers that ask for it.
    let groupLines: string[] = [];
    let groupedProducts = 0;
    let groupCount = 0;
    if (adapter.groupSimilar) {
      const keys = groupSimilar(
        prepared.map((p) => ({ supplierProductId: p.supplierProductId, name: p.row.name, categoryId: p.row.category_id, sellingPrice: p.row.selling_price, costPrice: p.row.cost_price })),
      );
      prepared = prepared.map((p) => withGroupKey(p, keys.get(p.supplierProductId) ?? null));
      groupedProducts = keys.size;
      groupCount = new Set(keys.values()).size;
      groupLines = [
        `Look-alike groups: ${groupCount} groups hold ${groupedProducts} products (the shop shows one card per group, ${groupedProducts - groupCount} fewer cards)`,
        ...describeGroups(keys, new Map(prepared.map((p) => [p.supplierProductId, p.row.name]))).map((g) => `  ${g.products} products e.g. ${g.examples.join(" | ")}`),
      ];
    }
    inStockCount = prepared.filter((p) => p.row.in_stock).length;
    const noPrice = prepared.filter((p) => p.row.selling_price === null).length;
    prepared.forEach((p) => p.unmappedVariantIds.forEach((id) => tally(unmappedVariants, id, p.row.name)));
    const priceFixedBelowCost = prepared.filter((p) => p.priceFixedBelowCost).length;

    const unmappedCategories = new Map<number, Tally>();
    for (const n of normalized) {
      if (n.supplierCategoryId !== null && !categoryNames[String(n.supplierCategoryId)]) tally(unmappedCategories, n.supplierCategoryId, n.name);
    }

    const stats: Record<string, unknown> = {
      supplier: adapter.code,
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
      groupCount,
      groupedProducts,
      categoryNames: top(categoryNamesSeen),
      withImages,
      withVariants,
      inStockCount,
      noPrice,
    };
    // A ready-to-paste config for the categories that still need a name (the feed's own names, when it gives them).
    const suggestion: Record<string, string> = {};
    for (const n of normalized) {
      if (n.supplierCategoryId !== null && n.categoryName && !categoryNames[String(n.supplierCategoryId)]) suggestion[String(n.supplierCategoryId)] = n.categoryName;
    }
    const probeLines = dryRun && adapter.probe ? await adapter.probe(normalized.slice(0, 2).map((n) => n.supplierProductId)) : [];
    const readable = [
      `Supplier: ${adapter.name}`,
      `Products: ${prepared.length} (skipped invalid: ${invalid}), pages: ${fetched.pagesFetched}, complete: ${fetched.complete}`,
      `Status values: ${top(statusCounts).map(([k, v]) => `${k} x${v}`).join(", ") || "none"}; stock field found: ${stockFieldDetected}`,
      `With images: ${withImages}, with variants: ${withVariants}, in stock: ${inStockCount}, without a price: ${noPrice}, price fixed because it was below cost: ${priceFixedBelowCost}`,
      ...groupLines,
      `Categories in the feed: ${top(categoryNamesSeen).map(([k, v]) => `${k} x${v}`).join(", ") || "none"}`,
      `Categories needing a name:`,
      ...topTally(unmappedCategories).map((c) => `  id ${c.id} (${c.products} products) e.g. ${c.examples.join(" | ")}`),
      `Variants needing a label:`,
      ...topTally(unmappedVariants, 15).map((v) => `  id ${v.id} (${v.products} products) e.g. ${v.examples.join(" | ")}`),
      ...(Object.keys(suggestion).length > 0 ? [`Paste into ${adapter.categoryConfigPath} (rename freely, delete the ones you do not want in the shop menu):`, JSON.stringify(suggestion, null, 2)] : []),
      ...(probeLines.length > 0 ? ["What the live API sends (shapes only):", ...probeLines] : []),
    ].join("\n");

    if (!db || runId === null) {
      const sample = prepared.slice(0, 3).map((p) => ({ id: p.supplierProductId, slug: p.candidateSlug, ...p.row, description_html: p.row.description_html ? "(present)" : null, images: p.imagePaths.length, variants: p.variants.length }));
      console.log(readable);
      console.log(JSON.stringify({ stats, sample }, null, 2));
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Dry run: ${adapter.name}\n\n\`\`\`\n${readable}\n\`\`\`\n`);
      return;
    }

    // Diff against what is already in the database
    const existing = await store.loadExistingProducts(db, adapter.id);
    const toWrite: PreparedProduct[] = [];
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

    const usedSlugs = await store.loadUsedSlugs(db);
    const existingImages = await store.loadImages(db, toWrite.flatMap((p) => existing.get(p.supplierProductId)?.id ?? []));
    const items: store.WriteItem[] = toWrite.map((p) => {
      const ex = existing.get(p.supplierProductId);
      let slug = ex?.slug ?? p.candidateSlug;
      if (!ex) {
        if (usedSlugs.has(slug)) slug = `${slug}-${p.supplierProductId}`;
        while (usedSlugs.has(slug)) slug += "-x";
        usedSlugs.add(slug);
      }
      return { prepared: p, slug, thumbnailUrl: thumbFor(p, ex ? existingImages.get(ex.id) : undefined, imageBase) };
    });

    const idMap = await store.upsertProducts(db, adapter.id, items);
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
      await store.markDiscontinued(db, adapter.id, missing);
      discontinued = missing.length;
    }
    const hideBlocked = mode === "full" && !allowHide && missing.length > 0;

    // One card per group: pick which product of each group the shop shows (an in-stock one first). Runs after products were saved or hidden.
    let groupRefreshError: string | null = null;
    if (adapter.groupSimilar) groupRefreshError = await store.refreshGroupHeads(db);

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
    if (groupRefreshError) problems.push(`Could not update the look-alike groups (is migration 0015 run?): ${groupRefreshError}`);
    const status = problems.length > 0 ? "partial" : "success";

    Object.assign(stats, { created, updated, unchanged, discontinued, imagesMirrored: mirrored, imagesFailed: failedImages, imagesPending: pendingLeft, seconds: Math.round((Date.now() - startedAt) / 1000) });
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

    const summary = `MELVORA BD ${adapter.name} sync (${mode}) ${status}: seen ${prepared.length}, new ${created}, updated ${updated}, discontinued ${discontinued}, images mirrored ${mirrored}, pending ${pendingLeft}.${problems.length ? ` ${problems.join("; ")}` : ""}`;
    console.log(summary);
    console.log(readable);
    console.log(JSON.stringify(stats, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${summary}\n\n\`\`\`\n${readable}\n\`\`\`\n\n\`\`\`json\n${JSON.stringify(stats, null, 2)}\n\`\`\`\n`);
    if (status !== "success" || mode === "full") await notifyAdmin(summary);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`${adapter.name} sync failed: ${message}`);
    if (db && runId !== null) await store.finishRun(db, runId, { status: "failed", error: message }).catch(() => undefined);
    await notifyAdmin(`MELVORA BD ${adapter.name} sync (${mode}) FAILED: ${message}. Existing catalog data was kept.`);
    process.exitCode = 1;
  }
}

void main();
