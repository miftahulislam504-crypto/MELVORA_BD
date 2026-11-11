import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dhakaDate, dhakaDayStart, dhakaMonth } from "./time";

describe("Dhaka day", () => {
  it("a late-evening UTC moment is already the next day in Dhaka", () => {
    const m = Date.parse("2026-11-09T19:30:00Z"); // 01:30 on the 10th in Dhaka
    assert.equal(dhakaDate(m), "2026-11-10");
    assert.equal(new Date(dhakaDayStart(m)).toISOString(), "2026-11-09T18:00:00.000Z");
  });
  it("a morning UTC moment is the same day", () => {
    const m = Date.parse("2026-11-09T05:00:00Z"); // 11:00 in Dhaka
    assert.equal(dhakaDate(m), "2026-11-09");
    assert.equal(new Date(dhakaDayStart(m)).toISOString(), "2026-11-08T18:00:00.000Z");
  });
  it("the day starts exactly at 18:00 UTC", () => {
    assert.equal(dhakaDate(Date.parse("2026-11-08T17:59:59Z")), "2026-11-08");
    assert.equal(dhakaDate(Date.parse("2026-11-08T18:00:00Z")), "2026-11-09");
  });
  it("has a month", () => {
    assert.equal(dhakaMonth(Date.parse("2026-12-31T20:00:00Z")), "2027-01");
  });
});
