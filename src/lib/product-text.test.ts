import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBlocks } from "./product-text";

test("paragraphs and bullet lists become blocks", () => {
  const blocks = parseBlocks("First line\ncontinues here.\n\nSecond paragraph.\n\n- One\n- Two\n* Three");
  assert.deepEqual(blocks, [
    { type: "p", text: "First line continues here." },
    { type: "p", text: "Second paragraph." },
    { type: "ul", items: ["One", "Two", "Three"] },
  ]);
});

test("a list straight after a paragraph and Windows line endings are handled", () => {
  assert.deepEqual(parseBlocks("Intro.\r\n- A\r\n- B\r\nOutro."), [
    { type: "p", text: "Intro." },
    { type: "ul", items: ["A", "B"] },
    { type: "p", text: "Outro." },
  ]);
});

test("empty and missing text give no blocks, and HTML stays plain text", () => {
  assert.deepEqual(parseBlocks(""), []);
  assert.deepEqual(parseBlocks(null), []);
  assert.deepEqual(parseBlocks("<b>x</b>"), [{ type: "p", text: "<b>x</b>" }]);
});
