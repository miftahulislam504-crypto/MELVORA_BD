import assert from "node:assert/strict";
import { test } from "node:test";
import type { Db } from "../lib/supabase";
import { ensureCategories, lastSuccessfulRunStart, replaceVariants, upsertProducts, type WriteItem } from "./db";
import type { PreparedProduct } from "./prepare";

interface Recorded {
  table: string;
  op: string;
  args: unknown[];
}

/** A tiny stand-in for the Supabase query builder: records what was asked and answers from `respond`. */
function fakeDb(respond: (rec: Recorded[], table: string, chain: string[]) => { data?: unknown; error?: { message: string } | null }) {
  const recorded: Recorded[] = [];
  const db = {
    from(table: string) {
      const chain: string[] = [];
      const builder: Record<string, unknown> = {};
      for (const op of ["select", "upsert", "insert", "delete", "update", "eq", "in", "not", "order", "limit", "range"]) {
        builder[op] = (...args: unknown[]) => {
          chain.push(op);
          recorded.push({ table, op, args });
          return builder;
        };
      }
      builder.maybeSingle = async () => ({ error: null, ...respond(recorded, table, chain) });
      builder.then = (resolve: (v: unknown) => unknown) => resolve({ error: null, ...respond(recorded, table, chain) });
      return builder;
    },
  };
  return { db: db as unknown as Db, recorded };
}

const prepared = (id: number): PreparedProduct => ({
  supplierProductId: id,
  supplierCategoryId: 5,
  candidateSlug: `p-${id}`,
  row: { category_id: null, product_code: null, name: `P${id}`, description_html: null, supplier_price: 1, supplier_discount: null, cost_price: 1, suggested_price: 2, selling_price: 2, compare_at_price: null, supplier_status: null, in_stock: true, is_discontinued: false },
  variants: [],
  imagePaths: [],
  unmappedVariantIds: [],
  priceFixedBelowCost: false,
  hash: `h${id}`,
});
const item = (id: number, hideOnCreate?: boolean): WriteItem => ({ prepared: prepared(id), slug: `p-${id}`, thumbnailUrl: null, ...(hideOnCreate === undefined ? {} : { hideOnCreate }) });

test("new products can be created hidden; existing ones never get is_visible written", async () => {
  const { db, recorded } = fakeDb((rec) => {
    const rows = rec.filter((r) => r.op === "upsert").at(-1)?.args[0] as { supplier_product_id: number }[];
    return { data: rows.map((r) => ({ id: `uuid-${r.supplier_product_id}`, supplier_product_id: r.supplier_product_id })) };
  });
  const ids = await upsertProducts(db, 7, [item(1), item(2, true), item(3, false), item(4, true)]);
  const upserts = recorded.filter((r) => r.op === "upsert");
  assert.equal(upserts.length, 2); // never one batch with mixed columns
  const [plain, hidden] = upserts.map((u) => u.args[0] as Record<string, unknown>[]);
  assert.deepEqual(plain.map((r) => r.supplier_product_id), [1, 3]);
  assert.deepEqual(hidden.map((r) => r.supplier_product_id), [2, 4]);
  for (const r of plain) assert.equal("is_visible" in r || "hidden_reason" in r, false);
  for (const r of hidden) {
    assert.equal(r.is_visible, false);
    assert.equal(r.hidden_reason, "manual"); // the value the admin screens and the check constraint know
    assert.equal(r.supplier_id, 7);
  }
  assert.deepEqual([...ids.keys()].sort(), [1, 2, 3, 4]);
});

test("with nothing hidden there is a single upsert, exactly as before", async () => {
  const { db, recorded } = fakeDb((rec) => ({ data: (rec.filter((r) => r.op === "upsert").at(-1)?.args[0] as { supplier_product_id: number }[]).map((r) => ({ id: "u", supplier_product_id: r.supplier_product_id })) }));
  await upsertProducts(db, 1, [item(1), item(2)]);
  assert.equal(recorded.filter((r) => r.op === "upsert").length, 1);
});

test("variant stock is saved when the supplier sends it, and defaults to true otherwise", async () => {
  const { db, recorded } = fakeDb(() => ({ data: null }));
  const base = { supplier_attribute_id: null, option_name: "Size" };
  const withStock: PreparedProduct = { ...prepared(1), variants: [{ ...base, supplier_variant_id: 1, option_value: "38", in_stock: false }, { ...base, supplier_variant_id: 2, option_value: "40", in_stock: true }, { ...base, supplier_variant_id: 3, option_value: "42" }] };
  await replaceVariants(db, [{ productId: "p1", prepared: withStock }]);
  const inserted = recorded.find((r) => r.op === "insert")?.args[0] as { supplier_variant_id: number; in_stock: boolean }[];
  assert.deepEqual(inserted.map((v) => [v.supplier_variant_id, v.in_stock]), [[1, false], [2, true], [3, true]]);
});

test("categories that stay hidden are labelled with the supplier's own name; named ones are unchanged", async () => {
  const { db, recorded } = fakeDb((rec, _t, chain) => {
    if (chain.includes("not")) return { data: [{ id: 100, supplier_category_id: 5 }, { id: 101, supplier_category_id: 8 }, { id: 102, supplier_category_id: 11 }] };
    if (rec.some((r) => r.op === "upsert")) return { data: null };
    return { data: [{ id: 1, supplier_id: 99, supplier_category_id: 5, name: "Blouse", slug: "blouse" }] }; // another supplier already owns the slug "blouse"
  });
  await ensureCategories(db, 7, [5, 8, 11], { "11": "Panjabi" }, new Map([[5, "Blouse"], [8, "Saree"]]));
  const writes = recorded.find((r) => r.op === "upsert")?.args[0] as { supplier_category_id: number; name: string; slug: string; is_visible: boolean }[];
  const byId = Object.fromEntries(writes.map((w) => [w.supplier_category_id, w]));
  assert.deepEqual([byId[5].name, byId[5].is_visible], ["Blouse", false]);
  assert.notEqual(byId[5].slug, "blouse"); // slug already taken by another supplier's category
  assert.deepEqual([byId[8].name, byId[8].slug, byId[8].is_visible], ["Saree", "saree", false]);
  assert.deepEqual([byId[11].name, byId[11].is_visible], ["Panjabi", true]); // named in the config file: visible, as before
});

test("without feed names the old naming (Category N, hidden) is kept for Mohasagor", async () => {
  const { db, recorded } = fakeDb((rec, _t, chain) => (chain.includes("not") ? { data: [{ id: 1, supplier_category_id: 123 }] } : rec.some((r) => r.op === "upsert") ? { data: null } : { data: [] }));
  await ensureCategories(db, 1, [123], {});
  const writes = recorded.find((r) => r.op === "upsert")?.args[0] as { name: string; slug: string; is_visible: boolean }[];
  assert.deepEqual([writes[0].name, writes[0].slug, writes[0].is_visible], ["Category 123", "category-123", false]);
});

test("the last good run is the newest 'success' of that supplier", async () => {
  const { db, recorded } = fakeDb(() => ({ data: { started_at: "2026-11-15T06:00:00+00:00" } }));
  assert.equal(await lastSuccessfulRunStart(db, 7), "2026-11-15T06:00:00+00:00");
  assert.deepEqual(recorded.find((r) => r.op === "eq" && r.args[0] === "status")?.args, ["status", "success"]);
  assert.deepEqual(recorded.find((r) => r.op === "eq" && r.args[0] === "supplier_id")?.args, ["supplier_id", 7]);
  const none = fakeDb(() => ({ data: null }));
  assert.equal(await lastSuccessfulRunStart(none.db, 7), null);
});
