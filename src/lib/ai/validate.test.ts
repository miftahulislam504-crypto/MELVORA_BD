import assert from "node:assert/strict";
import { test } from "node:test";
import { bengaliRatio, extractNumbers, hasEmoji, normalizeDigits, validateOutput, type JsonSchema } from "./validate";

test("Bengali digits become plain digits, and numbers ignore commas and links", () => {
  assert.equal(normalizeDigits("৫৪৯ টাকা"), "549 টাকা");
  assert.deepEqual(extractNumbers("দাম ৳1,299 বা ১২৯৯"), ["1299", "1299"]);
  assert.deepEqual(extractNumbers("দেখুন https://shop.example/product/tee-4821 এখানে"), []);
  assert.deepEqual(extractNumbers("ওজন 2.50 কেজি"), ["2.50"]);
});

test("emoji of every kind are found, Bengali conjuncts with a joiner are not", () => {
  for (const text of ["দারুণ 😍", "ভালো 👍🏽", "🇧🇩 দেশ", "স্টার ⭐", "১️⃣ নম্বর"]) assert.ok(hasEmoji(text), text);
  for (const text of ["র‍্যাব ও ক্যাশ অন ডেলিভারি", "দাম ৳549।", "Size: 42, 100% cotton"]) assert.ok(!hasEmoji(text), text);
});

test("the Bengali share ignores links, hashtags, digits, the taka sign and allowed words", () => {
  assert.equal(bengaliRatio("এই পণ্যটি খুবই ভালো"), 1);
  assert.equal(bengaliRatio("৳৫৪৯ ১২৩ https://shop.example #tag"), null);
  assert.ok((bengaliRatio("Cotton Polo Shirt পণ্য") ?? 1) < 0.5);
  assert.equal(bengaliRatio("Cotton Polo Shirt এখন স্টকে আছে", ["Cotton Polo Shirt"]), 1);
  assert.equal(bengaliRatio("MIx Shop BD থেকে কিনুন", ["mix shop bd"]), 1);
});

test("plain text: length, emoji, forbidden phrases and reasoning blocks", () => {
  assert.equal(validateOutput("", {}).ok, false);
  assert.equal(validateOutput("<think>hmm</think>", {}).ok, false);
  const ok = validateOutput("<think>planning…</think>দারুণ একটি পণ্য", { minChars: 5 });
  assert.ok(ok.ok && ok.text === "দারুণ একটি পণ্য");
  assert.deepEqual(validateOutput("ছোট", { minChars: 10 }), { ok: false, reason: "answer too short" });
  assert.deepEqual(validateOutput("অনেক বড় লেখা", { maxChars: 5 }), { ok: false, reason: "answer too long" });
  assert.deepEqual(validateOutput("সুন্দর পণ্য 😍", {}), { ok: false, reason: "contains an emoji" });
  assert.ok(validateOutput("সুন্দর পণ্য 😍", { allowEmoji: true }).ok);
  const forbidden = validateOutput("১০০% Guarantee সহ", { forbid: ["guarantee"] });
  assert.ok(!forbidden.ok && forbidden.reason.includes("forbidden"));
});

test("language check: enough Bengali passes, an English answer fails", () => {
  assert.ok(validateOutput("এই টি-শার্টটি নরম কটনের তৈরি", { bengaliMinRatio: 0.6 }).ok);
  const english = validateOutput("This t-shirt is made of soft cotton", { bengaliMinRatio: 0.6 });
  assert.ok(!english.ok && english.reason.startsWith("not enough Bengali"));
  assert.ok(!validateOutput("১২৩ ৳", { bengaliMinRatio: 0.6 }).ok, "no letters at all");
});

test("number check: the price must appear, nothing new may appear, Bengali digits are the same numbers", () => {
  const numbers = { required: ["549"], allowed: ["25", "42"] };
  assert.ok(validateOutput("দাম মাত্র ৳549", { numbers }).ok);
  assert.ok(validateOutput("দাম মাত্র ৳৫৪৯, সাইজ ৪২", { numbers }).ok);
  assert.deepEqual(validateOutput("দাম মাত্র ৳599", { numbers }), { ok: false, reason: "the number 549 is missing" });
  assert.deepEqual(validateOutput("দাম ৳549, ৩০% ছাড়", { numbers }), { ok: false, reason: "the number 30 was not in the facts" });
  assert.ok(validateOutput("দাম ৳549 https://shop.example/p/9981", { numbers }).ok, "digits in a link do not count");
  assert.ok(validateOutput("কোনো দাম নেই", { numbers: { required: [], allowed: [] } }).ok);
});

const schema: JsonSchema = {
  type: "object",
  required: ["category"],
  properties: { category: { type: "string", enum: ["price", "stock"] }, note: { type: "string", maxLength: 20 }, score: { type: "integer", minimum: 0, maximum: 10 } },
};

test("JSON: fences and chatter around the object are tolerated, wrong shapes are not", () => {
  const good = validateOutput('Here you go:\n```json\n{"category":"price"}\n```', { json: schema });
  assert.ok(good.ok && (good.value as { category: string }).category === "price");
  assert.ok(validateOutput('{"category":"stock","score":3}', { json: schema }).ok);
  for (const [raw, part] of [
    ["no json here", "no JSON object"],
    ['{"category": "price"', "no JSON object"],
    ["{category: price}", "could not be parsed"],
    ["[1,2]", "no JSON object"],
    ['{"note":"x"}', "category is missing"],
    ['{"category":"refund"}', "must be one of"],
    ['{"category":"price","score":2.5}', "whole number"],
    ['{"category":"price","score":11}', "too large"],
    ['{"category":"price","note":"this note is far too long to accept"}', "too long"],
  ] as const) {
    const v = validateOutput(raw, { json: schema });
    assert.ok(!v.ok && v.reason.includes(part), `${raw} -> ${JSON.stringify(v)}`);
  }
});

test("JSON: fixed choices are not run through the language and emoji checks, free text is", () => {
  const s: JsonSchema = { type: "object", required: ["category", "reply"], properties: { category: { type: "string", enum: ["price"] }, reply: { type: "string" } } };
  assert.ok(validateOutput('{"category":"price","reply":"ধন্যবাদ আপনাকে"}', { json: s, bengaliMinRatio: 0.9 }).ok);
  assert.ok(!validateOutput('{"category":"price","reply":"Thanks a lot"}', { json: s, bengaliMinRatio: 0.9 }).ok);
  assert.ok(!validateOutput('{"category":"price","reply":"ধন্যবাদ 😍"}', { json: s }).ok);
});
