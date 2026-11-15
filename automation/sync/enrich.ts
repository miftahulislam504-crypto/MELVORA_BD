import type { DetailSupport } from "./adapter";
import type { NormalizedProduct } from "./normalize";
import type { PreparedProduct } from "./prepare";
import type { RawProduct } from "./supplier";

export interface EnrichResult {
  /** What should be written: products with their detail, plus new ones saved from the list row and marked pending. */
  kept: PreparedProduct[];
  fetched: number;
  /** Detail requests that failed, or were skipped because the endpoint kept failing. */
  failed: number;
  /** New products saved without detail (failed or over budget); a later run fills them in. */
  pending: number;
  /** Existing products left exactly as they are because their detail could not be read. They are retried next run. */
  skippedExisting: number;
}

/** After this many failures in a row the detail endpoint is treated as down for the rest of the run. */
const GIVE_UP_AFTER = 5;

/**
 * For products found new or changed in the list, read the full detail (gallery, description) and prepare again.
 *
 * Safety rules:
 *  - A changed product that already exists is never written from the thin list row: if its detail cannot be read it
 *    is skipped entirely, so the description and photos already saved are not wiped. It is retried on the next run.
 *  - A new product has nothing to lose: if its detail cannot be read (or the budget is used up) it is saved from the
 *    list row with the hash marked "~pending". The marker never equals a fresh list hash, so the next run tries again.
 *  - The stored hash is always the list hash, so the next run can tell what changed without any detail request.
 */
export async function enrichWithDetail(opts: {
  toWrite: PreparedProduct[];
  existingIds: ReadonlySet<number>;
  rawById: ReadonlyMap<number, RawProduct>;
  detail: DetailSupport;
  normalize: (raw: RawProduct) => NormalizedProduct | null;
  prepare: (n: NormalizedProduct) => PreparedProduct;
}): Promise<EnrichResult> {
  const { toWrite, existingIds, rawById, detail } = opts;
  const result: EnrichResult = { kept: [], fetched: 0, failed: 0, pending: 0, skippedExisting: 0 };
  let newLeft = detail.newBudget;
  let failedInARow = 0;

  const keepPending = (p: PreparedProduct) => {
    result.pending++;
    result.kept.push({ ...p, hash: `${p.hash}~pending` });
  };

  for (const p of toWrite) {
    const isNew = !existingIds.has(p.supplierProductId);
    const raw = rawById.get(p.supplierProductId);
    if (!raw) {
      result.kept.push(p);
      continue;
    }
    if (isNew && newLeft <= 0) {
      keepPending(p);
      continue;
    }
    if (failedInARow >= GIVE_UP_AFTER) {
      result.failed++;
      if (isNew) keepPending(p);
      else result.skippedExisting++;
      continue;
    }
    try {
      const full = await detail.fetch(p.supplierProductId);
      const merged = full ? opts.normalize(detail.merge(raw, full)) : null;
      if (!merged) throw new Error(full ? "detail could not be read" : "detail not found");
      result.kept.push({ ...opts.prepare(merged), hash: p.hash });
      result.fetched++;
      failedInARow = 0;
      if (isNew) newLeft--;
    } catch {
      result.failed++;
      failedInARow++;
      if (isNew) keepPending(p);
      else result.skippedExisting++;
    }
  }
  return result;
}
