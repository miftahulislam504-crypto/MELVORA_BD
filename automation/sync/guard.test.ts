import assert from "node:assert/strict";
import { test } from "node:test";
import { shouldDiscontinueMissing } from "./guard";

test("only full, complete runs with a healthy feed may hide products", () => {
  assert.equal(shouldDiscontinueMissing({ mode: "full", complete: true, seenCount: 95, knownActiveCount: 100 }), true);
  assert.equal(shouldDiscontinueMissing({ mode: "quick", complete: true, seenCount: 100, knownActiveCount: 100 }), false);
  assert.equal(shouldDiscontinueMissing({ mode: "full", complete: false, seenCount: 100, knownActiveCount: 100 }), false);
  assert.equal(shouldDiscontinueMissing({ mode: "full", complete: true, seenCount: 10, knownActiveCount: 100 }), false);
  assert.equal(shouldDiscontinueMissing({ mode: "full", complete: true, seenCount: 0, knownActiveCount: 0 }), true);
});
