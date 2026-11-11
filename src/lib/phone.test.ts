import assert from "node:assert/strict";
import { test } from "node:test";
import { maskPhone, normalizeBdPhone } from "./phone";

test("normalizeBdPhone accepts the common ways people type a number", () => {
  for (const input of ["01712345678", "017 1234 5678", "017-1234-5678", "+8801712345678", "8801712345678", "008801712345678", "1712345678", "০১৭১২৩৪৫৬৭৮", "+880 1712-345678"]) {
    assert.equal(normalizeBdPhone(input), "01712345678", input);
  }
});

test("normalizeBdPhone rejects numbers that cannot be a Bangladesh mobile", () => {
  for (const input of ["", "   ", "0171234567", "017123456789", "01212345678", "02712345678", "abc", "0171234567a", "+8801712", "+8801712345678 9", null, undefined]) {
    assert.equal(normalizeBdPhone(input), null, String(input));
  }
});

test("maskPhone hides the middle digits", () => {
  assert.equal(maskPhone("01712345678"), "017•••••678");
  assert.equal(maskPhone("123"), "123");
});
