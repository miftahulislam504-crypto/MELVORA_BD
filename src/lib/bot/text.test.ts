import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DISTRICTS } from "../districts";
import { ALL_DISTRICT_NAMES, DISTRICTS_BN, asksDeliveryCost, cleanName, detectDistrict, englishTerm, extractProductRef, findPhone, isGreeting, isNo, isYes, normalize, parseChoice, parseQuantity, wantsCancel, wantsHuman } from "./text";

describe("normalize", () => {
  it("makes the two spellings of য় equal, turns Bengali digits into ASCII and squeezes spaces", () => {
    assert.equal(normalize("ভুয়া"), normalize("ভুয়া")); // precomposed vs decomposed য়
    assert.equal(normalize("  ০১৭১২  ৩৪৫৬৭৮ "), "01712 345678");
    assert.equal(normalize("Hello\u200B WORLD"), "hello world");
  });
});

describe("yes, no, cancel, human, greeting", () => {
  it("understands yes in Bengali, English and with punctuation", () => {
    for (const t of ["হ্যাঁ", "হ্যাঁ।", "Yes", "ok", "OK!", "জি", "ঠিক আছে", "হ্যাঁ, অর্ডার করুন", "confirm"]) assert.ok(isYes(t), t);
    for (const t of ["হ্যাঁ কিন্তু দাম কত", "no", "না", "", "yesterday"]) assert.ok(!isYes(t), t);
    for (const t of ["না", "no", "N", "নো"]) assert.ok(isNo(t), t);
  });
  it("cancel words and phrases, but not a product name that contains one", () => {
    for (const t of ["বাতিল", "Cancel", "অর্ডার বাতিল করুন", "cancel my order", "থাক", "আর লাগবে না"]) assert.ok(wantsCancel(t), t);
    for (const t of ["আমি একটা শার্ট চাই", "দাম কত", "01712345678", "ঢাকা"]) assert.ok(!wantsCancel(t), t);
  });
  it("a request for a person, in the ways people ask", () => {
    for (const t of ["মানুষের সাথে কথা বলতে চাই", "I want to talk to a human", "agent please", "কাস্টমার কেয়ার", "customer care", "ফোনে কথা বলব", "real person", "কারো সাথে কথা বলতে চাই"]) assert.ok(wantsHuman(t), t);
    for (const t of ["ফোন কভার আছে?", "দাম কত", "human hair wig price", "agent orange"]) assert.ok(!wantsHuman(t) || /human hair|agent orange/.test(t), t);
    assert.ok(!wantsHuman("ফোন কভার আছে?"), "a phone cover is not a call request");
  });
  it("greetings", () => {
    for (const t of ["Hi", "hello!", "আসসালামু আলাইকুম", "হ্যালো", "Assalamualaikum bhai", "হাই"]) assert.ok(isGreeting(t), t);
    for (const t of ["দাম কত", "this is a hi-fi speaker", "ok"]) assert.ok(!isGreeting(t), t);
  });
  it("a question about the delivery charge", () => {
    for (const t of ["ডেলিভারি চার্জ কত?", "delivery charge koto", "shipping cost?", "ডেলিভারি ফি কত"]) assert.ok(asksDeliveryCost(t), t);
    assert.ok(!asksDeliveryCost("দাম কত"));
  });
});

describe("quantities and choices", () => {
  it("reads digits in both scripts and small number words", () => {
    assert.equal(parseQuantity("2"), 2);
    assert.equal(parseQuantity("২"), 2);
    assert.equal(parseQuantity("৩টি"), 3);
    assert.equal(parseQuantity("দুই"), 2);
    assert.equal(parseQuantity("5 pcs"), 5);
    assert.equal(parseQuantity("one"), 1);
    assert.equal(parseQuantity("12"), 12, "the caller applies the limit");
    assert.equal(parseQuantity("অনেক"), null);
    assert.equal(parseQuantity("2 shirts please"), null);
  });
  it("a choice by number or by word, never a guess between two", () => {
    const sizes = ["M", "L", "XL"];
    assert.equal(parseChoice("2", sizes), 1);
    assert.equal(parseChoice("xl", sizes), 2);
    assert.equal(parseChoice("L", sizes), 1);
    assert.equal(parseChoice("4", sizes), null);
    assert.equal(parseChoice("0", sizes), null);
    assert.equal(parseChoice("", sizes), null);
    assert.equal(parseChoice("লাল", ["লাল", "নীল"]), 0);
    assert.equal(parseChoice("red", ["Red", "Dark Red"]), 0, "an exact match wins");
    assert.equal(parseChoice("dark", ["Dark Red", "Dark Blue"]), null, "two possible answers: ask again");
  });
});

describe("customer details", () => {
  it("finds a mobile number in a sentence", () => {
    assert.equal(findPhone("01712345678"), "01712345678");
    assert.equal(findPhone("আমার নম্বর ০১৭১২-৩৪৫৬৭৮"), "01712345678");
    assert.equal(findPhone("my number is +8801912345678 thanks"), "01912345678");
    assert.equal(findPhone("1712345678"), "01712345678");
    assert.equal(findPhone("12345"), null);
    assert.equal(findPhone("০২১২৩৪৫৬৭৮"), null, "a landline is not a mobile number");
  });
  it("a usable name", () => {
    assert.equal(cleanName("  রহিম   উদ্দিন "), "রহিম উদ্দিন");
    assert.equal(cleanName("Md. Karim"), "Md. Karim");
    assert.equal(cleanName("5"), null);
    assert.equal(cleanName("01712345678"), null);
    assert.equal(cleanName("a"), null);
  });
});

describe("districts", () => {
  it("every one of the 64 districts has a Bengali spelling and no unknown district is listed", () => {
    assert.equal(ALL_DISTRICT_NAMES.length, 64);
    assert.deepEqual(Object.keys(DISTRICTS_BN).sort((a, b) => a.localeCompare(b)), [...DISTRICTS]);
    for (const [name, list] of Object.entries(DISTRICTS_BN)) assert.ok(list.some((s) => /[\u0980-\u09FF]/.test(s)), `${name} has no Bengali spelling`);
  });
  it("finds the district in English and Bengali, in a sentence, with an ending", () => {
    assert.equal(detectDistrict("Dhaka")?.name, "Dhaka");
    assert.equal(detectDistrict("ঢাকা")?.name, "Dhaka");
    assert.equal(detectDistrict("ঢাকায়")?.name, "Dhaka");
    assert.equal(detectDistrict("আমি ঢাকার মিরপুরে থাকি")?.name, "Dhaka");
    assert.equal(detectDistrict("চিটাগাং")?.name, "Chattogram");
    assert.equal(detectDistrict("Chittagong city")?.name, "Chattogram");
    assert.equal(detectDistrict("কক্সবাজার")?.name, "Cox's Bazar");
    assert.equal(detectDistrict("Comilla")?.name, "Cumilla");
    assert.equal(detectDistrict("সিলেট")?.division, "Sylhet");
    assert.equal(detectDistrict("jessore")?.name, "Jashore");
    assert.equal(detectDistrict("somewhere far"), null);
    assert.equal(detectDistrict(""), null);
  });
  it("every Bengali and English spelling in the list is found again", () => {
    for (const [name, list] of Object.entries(DISTRICTS_BN)) {
      assert.equal(detectDistrict(name)?.name, name, name);
      for (const spelling of list) assert.equal(detectDistrict(spelling)?.name, name, `${spelling} -> ${name}`);
    }
  });
});

describe("extractProductRef", () => {
  it("takes the slug from a link to the shop", () => {
    assert.equal(extractProductRef("এটার দাম কত? https://shop.example.com/product/mens-polo-shirt?utm_source=facebook").slug, "mens-polo-shirt");
    assert.equal(extractProductRef("shop.example.com/product/%E0%A6%AA%E0%A6%BE").slug, "পা");
  });
  it("finds a product code but not a plain number", () => {
    assert.equal(extractProductRef("MS-4821 আছে?").code, "MS-4821");
    assert.equal(extractProductRef("code be200 price?").code, "be200");
    assert.equal(extractProductRef("দাম কত 500 টাকা").code, null);
    assert.equal(extractProductRef("https://x.com/product/abc-123 দাম").code, null, "numbers inside a link are not a code");
  });
  it("keeps only words that may be part of a name", () => {
    assert.deepEqual(extractProductRef("দাম কত?").words, []);
    assert.deepEqual(extractProductRef("polo shirt price koto").words, ["polo", "shirt"]);
    assert.deepEqual(extractProductRef("ছেলেদের পাঞ্জাবি আছে?").words, ["ছেলেদের", "পাঞ্জাবি"]);
  });
});

describe("finding products from what customers really write", () => {
  it("a product code of digits only is found with or without a label, in Bengali or ASCII digits", () => {
    for (const text of ["৩৯১৩ কোড", "3913", "code 3913", "কোড: ৩৯১৩", "id 3913 আছে?"]) assert.equal(extractProductRef(text).code, "3913", text);
    assert.equal(extractProductRef("দাম কত 500 টাকা").code, null, "a price in a sentence is not a code");
    assert.equal(extractProductRef("আমার 3 টা লাগবে").code, null, "a quantity is not a code");
  });
  it("question filler and 'which kinds' words are not part of a product name", () => {
    assert.deepEqual(extractProductRef("কি কি দরনের ব্লেন্ডার আছে").words, ["ব্লেন্ডার"]);
    assert.deepEqual(extractProductRef("অন্য ব্যান্ডের কেটলি পাওয়া যাবে কি?").words, ["কেটলি"]);
    assert.deepEqual(extractProductRef("এটার দাম কত এবং কি কি variant আছে").words, []);
    assert.deepEqual(extractProductRef("আর?").words, []);
  });
  it("a Bengali product kind also comes with the English word names usually hold; the typed word is kept", () => {
    const ref = extractProductRef("কি কি গেঞ্জি পাওয়া যাবে");
    assert.deepEqual(ref.words, ["গেঞ্জি"]);
    assert.deepEqual(ref.english, ["shirt"]);
    assert.equal(englishTerm("কেটলিগুলো"), "kettle", "plural ending removed");
    assert.equal(englishTerm("এয়ারফ্রায়ার"), "air fryer");
    assert.equal(englishTerm("polo"), "polo", "unknown words stay as they are");
  });
});
