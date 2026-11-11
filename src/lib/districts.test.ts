import assert from "node:assert/strict";
import { test } from "node:test";
import { DISTRICTS, DIVISIONS, findDistrict } from "./districts";

test("there are 64 districts in 8 divisions, with no duplicates", () => {
  assert.equal(DIVISIONS.length, 8);
  assert.equal(DISTRICTS.length, 64);
  assert.equal(new Set(DISTRICTS.map((d) => d.toLowerCase())).size, 64);
});

test("findDistrict ignores case and spacing, and returns the canonical name and division", () => {
  assert.deepEqual(findDistrict("  dhaka "), { name: "Dhaka", division: "Dhaka" });
  assert.deepEqual(findDistrict("COX’S BAZAR"), { name: "Cox's Bazar", division: "Chattogram" });
  assert.deepEqual(findDistrict("sylhet"), { name: "Sylhet", division: "Sylhet" });
});

test("findDistrict returns null for anything that is not a district", () => {
  assert.equal(findDistrict("Mirpur"), null);
  assert.equal(findDistrict(""), null);
  assert.equal(findDistrict(null), null);
});
