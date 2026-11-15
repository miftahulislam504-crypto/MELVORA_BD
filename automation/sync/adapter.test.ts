import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createAdapter, isSupplierCode } from "./adapter";

const keys = ["SUPPLIER_API_KEY", "SUPPLIER_SECRET_KEY", "SUPPLIER_ACTIVE_STATUSES", "DROPBAZAR_API_KEY", "DROPBAZAR_API_BASE_URL"];
const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of keys) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

test("knows its suppliers", () => {
  assert.equal(isSupplierCode("dropbazar"), true);
  assert.equal(isSupplierCode("mohasagor"), true);
  assert.equal(isSupplierCode("other"), false);
  assert.equal(isSupplierCode(undefined), false);
});

test("DropbazarBD needs its key, and the Mohasagor status list never applies to it", () => {
  delete process.env.DROPBAZAR_API_KEY;
  assert.throws(() => createAdapter("dropbazar"), /DROPBAZAR_API_KEY/);
  process.env.DROPBAZAR_API_KEY = "tok";
  process.env.SUPPLIER_ACTIVE_STATUSES = "1,3";
  const a = createAdapter("dropbazar");
  assert.equal(a.id, 2);
  assert.equal(a.activeStatuses, null);
  assert.equal(a.imageBase, "https://www.dropbazarbd.com");
  assert.equal(a.categoryConfigPath, "config/categories.dropbazar.json");
  assert.equal(a.slugTag, "db");
});

test("Mohasagor keeps its old behaviour and files", () => {
  process.env.SUPPLIER_API_KEY = "k";
  process.env.SUPPLIER_SECRET_KEY = "s";
  process.env.SUPPLIER_ACTIVE_STATUSES = "1, 3";
  const a = createAdapter("mohasagor");
  assert.equal(a.id, 1);
  assert.deepEqual([...(a.activeStatuses ?? [])], [1, 3]);
  assert.equal(a.categoryConfigPath, "config/categories.json");
  assert.equal(a.variantConfigPath, "config/variants.json");
  assert.equal(a.slugTag, undefined);
});
