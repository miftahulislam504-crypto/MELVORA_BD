import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { contrastRatio } from "./page-checks";

const css = readFileSync(join(__dirname, "..", "..", "src", "app", "globals.css"), "utf8");
const token = (name: string): string => {
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, "i").exec(css);
  assert.ok(match, `colour token ${name} not found in globals.css`);
  return match[1];
};

test("contrastRatio matches known values", () => {
  assert.equal(contrastRatio("#000000", "#ffffff").toFixed(2), "21.00");
  assert.equal(contrastRatio("#ffffff", "#ffffff").toFixed(2), "1.00");
  assert.equal(contrastRatio("#777777", "#ffffff").toFixed(2), "4.48");
  assert.throws(() => contrastRatio("red", "#fff"));
});

// WCAG AA: 4.5:1 for normal text. Every text/background pair the design actually uses.
const PAIRS: [string, string, string][] = [
  ["ink", "canvas", "body text"],
  ["ink", "surface", "text on grey panels"],
  ["muted", "canvas", "secondary text"],
  ["muted", "surface", "footer and panel secondary text"],
  ["brand-700", "canvas", "links"],
  ["brand-700", "brand-50", "links on tinted panels"],
  ["brand-800", "brand-50", "light button text"],
  ["canvas", "brand-700", "primary button text"],
  ["canvas", "brand-800", "primary button hover text"],
  ["sale", "canvas", "sale price"],
  ["success", "canvas", "in stock"],
  ["warning", "canvas", "warnings"],
  ["danger", "canvas", "errors and out of stock"],
];

for (const [fg, bg, use] of PAIRS) {
  test(`contrast: ${use} (${fg} on ${bg}) reaches 4.5:1`, () => {
    const ratio = contrastRatio(token(fg), token(bg));
    assert.ok(ratio >= 4.5, `${fg} ${token(fg)} on ${bg} ${token(bg)} is only ${ratio.toFixed(2)}:1`);
  });
}
