import assert from "node:assert/strict";
import { test } from "node:test";
import { computeShipping, DEFAULT_SHIPPING, readShippingConfig, shippingConfig } from "./shipping";

test("inside Dhaka and outside Dhaka get their own fee", () => {
  const cfg = { insideDhakaFee: 70, outsideDhakaFee: 130, insideDhakaDistricts: ["Dhaka", "Gazipur"] };
  assert.deepEqual(computeShipping("Dhaka", cfg), { fee: 70, zone: "inside-dhaka" });
  assert.deepEqual(computeShipping(" gazipur ", cfg), { fee: 70, zone: "inside-dhaka" });
  assert.deepEqual(computeShipping("Sylhet", cfg), { fee: 130, zone: "outside-dhaka" });
});

test("readShippingConfig falls back field by field when the file has bad values", () => {
  assert.deepEqual(readShippingConfig({ insideDhakaFee: "60", outsideDhakaFee: -5, insideDhakaDistricts: [] }), DEFAULT_SHIPPING);
  assert.deepEqual(readShippingConfig(null), DEFAULT_SHIPPING);
  assert.deepEqual(readShippingConfig({ insideDhakaFee: 50, outsideDhakaFee: 100, insideDhakaDistricts: ["Dhaka", 5, ""] }), {
    insideDhakaFee: 50,
    outsideDhakaFee: 100,
    insideDhakaDistricts: ["Dhaka"],
  });
});

test("config/shipping.json is valid and loads", () => {
  assert.ok(shippingConfig.insideDhakaFee >= 0 && shippingConfig.outsideDhakaFee >= 0);
  assert.ok(shippingConfig.insideDhakaDistricts.includes("Dhaka"));
});
