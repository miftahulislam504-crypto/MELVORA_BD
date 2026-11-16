import assert from "node:assert/strict";
import { test } from "node:test";
import { signBody } from "./bot/signature";
import { canAdvance, mapDropbazarStatus, orderStatusFromSuppliers, statusPath, verifyDropbazarSignature } from "./dropbazar-webhook";

const SECRET = "whsec_test_secret";
const NOW = 1_800_000_000;
const body = JSON.stringify({ delivery_id: 512, event: "order.status_changed", data: { id: 8123, status: "shipped" } });
const sign = async (t: number | string, raw = body, secret = SECRET) => `t=${t},v1=${await signBody(`${t}.${raw}`, secret)}`;

test("a correctly signed call passes", async () => {
  assert.equal(await verifyDropbazarSignature(body, await sign(NOW), SECRET, NOW), true);
});

test("a changed body, a wrong secret, a missing header or no secret all fail", async () => {
  const header = await sign(NOW);
  assert.equal(await verifyDropbazarSignature(body + " ", header, SECRET, NOW), false);
  assert.equal(await verifyDropbazarSignature(body, header, "another", NOW), false);
  assert.equal(await verifyDropbazarSignature(body, null, SECRET, NOW), false);
  assert.equal(await verifyDropbazarSignature(body, "", SECRET, NOW), false);
  assert.equal(await verifyDropbazarSignature(body, header, undefined, NOW), false);
  assert.equal(await verifyDropbazarSignature(body, `t=${NOW}`, SECRET, NOW), false);
  assert.equal(await verifyDropbazarSignature(body, `t=${NOW},v1=zzzz`, SECRET, NOW), false);
});

test("the timestamp is part of what is signed", async () => {
  const header = await sign(NOW);
  assert.equal(await verifyDropbazarSignature(body, header.replace(`t=${NOW}`, `t=${NOW + 1}`), SECRET, NOW), false);
});

test("a very old signature is refused, a retry from an hour ago is not", async () => {
  assert.equal(await verifyDropbazarSignature(body, await sign(NOW - 2 * 24 * 3600), SECRET, NOW), false);
  assert.equal(await verifyDropbazarSignature(body, await sign(NOW - 3600), SECRET, NOW), true);
});

test("milliseconds timestamps and several v1 values (secret rotation) are understood", async () => {
  assert.equal(await verifyDropbazarSignature(body, await sign(NOW * 1000), SECRET, NOW), true);
  const good = await sign(NOW);
  const header = `t=${NOW},v1=${"0".repeat(64)},${good.split(",")[1]}`;
  assert.equal(await verifyDropbazarSignature(body, header, SECRET, NOW), true);
});

test("statuses are mapped from the public status, then from order_process", () => {
  assert.equal(mapDropbazarStatus({ status: "shipped" }), "shipped");
  assert.equal(mapDropbazarStatus({ status: "Canceled" }), "cancelled");
  assert.equal(mapDropbazarStatus({ order_process: "courier_pending" }), "shipped");
  assert.equal(mapDropbazarStatus({ order_process: "partial_delivered" }), "delivered");
  assert.equal(mapDropbazarStatus({ order_process: "courier_returned" }), "returned");
  assert.equal(mapDropbazarStatus({ order_process: "packed" }), "processing");
  assert.equal(mapDropbazarStatus({ status: "something_new", order_process: "packed" }), "processing");
  assert.equal(mapDropbazarStatus({ status: "something_new" }), null);
  assert.equal(mapDropbazarStatus({}), null);
});

test("a late or repeated event never undoes a newer one", () => {
  assert.equal(canAdvance("shipped", "processing"), false);
  assert.equal(canAdvance("shipped", "shipped"), false);
  assert.equal(canAdvance("placed", "shipped"), true);
  assert.equal(canAdvance("processing", "delivered"), true);
  assert.equal(canAdvance("delivered", "returned"), true);
  assert.equal(canAdvance("delivered", "shipped"), false);
  assert.equal(canAdvance("cancelled", "placed"), false);
  assert.equal(canAdvance("returned", "delivered"), false);
  assert.equal(canAdvance("pending", "placed"), true);
});

test("our order moves only through the steps the database allows", () => {
  assert.deepEqual(statusPath("confirmed", "sent_to_supplier"), ["sent_to_supplier"]);
  assert.deepEqual(statusPath("confirmed", "shipped"), ["sent_to_supplier", "shipped"]);
  assert.deepEqual(statusPath("sent_to_supplier", "delivered"), ["shipped", "delivered"]);
  assert.deepEqual(statusPath("sent_to_supplier", "cancelled"), ["cancelled"]);
  assert.deepEqual(statusPath("shipped", "shipped"), []);
  assert.equal(statusPath("shipped", "cancelled"), null);
  assert.equal(statusPath("delivered", "shipped"), null);
  assert.equal(statusPath("cancelled", "shipped"), null);
});

test("an order with two suppliers moves on only when both have", () => {
  assert.equal(orderStatusFromSuppliers(["shipped"]), "shipped");
  assert.equal(orderStatusFromSuppliers(["delivered"]), "delivered");
  assert.equal(orderStatusFromSuppliers(["shipped", "placed"]), null);
  assert.equal(orderStatusFromSuppliers(["shipped", "delivered"]), "shipped");
  assert.equal(orderStatusFromSuppliers(["delivered", "delivered"]), "delivered");
  assert.equal(orderStatusFromSuppliers(["delivered", "returned"]), "delivered");
  assert.equal(orderStatusFromSuppliers(["cancelled", "cancelled"]), "cancelled");
  assert.equal(orderStatusFromSuppliers(["returned"]), "returned");
  assert.equal(orderStatusFromSuppliers(["processing"]), null);
  assert.equal(orderStatusFromSuppliers(["refunded"]), null);
  assert.equal(orderStatusFromSuppliers([]), null);
});
