import { DIVISIONS, findDistrict } from "../districts";
import { normalizeBdPhone, toAsciiDigits } from "../phone";

/**
 * Reading what a customer typed. Bengali, English and Bengali written in English letters all turn up in Bangladesh,
 * so every check works on text that has been normalised first: Unicode NFC (so the two ways of writing য় compare equal),
 * Bengali digits turned into ASCII, lower case, one space between words.
 */

const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/g;

export function normalize(input: string): string {
  return toAsciiDigits(input.normalize("NFC").replace(ZERO_WIDTH, "")).toLowerCase().replace(/\s+/g, " ").trim();
}

/** Only letters, marks (Bengali vowel signs are marks), digits and spaces. */
const bare = (input: string): string => normalize(input).replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** A regular expression written with normalised text, so patterns and customer text always compare like with like. */
const rx = (source: string): RegExp => new RegExp(source.normalize("NFC"), "iu");
const wordSet = (...words: string[]): Set<string> => new Set(words.map(bare));

export const hasLetters = (text: string): boolean => /[\p{L}]/u.test(text);

/* ---------------------------------------------------------------- yes / no / cancel / human / greeting */

const YES = wordSet("yes", "y", "ok", "okay", "confirm", "confirmed", "ha", "haa", "hae", "হ্যাঁ", "হ্যা", "হাঁ", "হা", "জি", "জি হ্যাঁ", "ঠিক আছে", "ঠিকআছে", "কনফার্ম", "অর্ডার করুন", "অর্ডার কনফার্ম", "হ্যাঁ অর্ডার করুন", "yes confirm", "confirm order");
const NO = wordSet("no", "n", "না", "নাহ", "নো", "নয়");

export const isYes = (text: string): boolean => YES.has(bare(text));
export const isNo = (text: string): boolean => NO.has(bare(text));

const CANCEL_WORDS = wordSet("cancel", "stop", "exit", "quit", "বাতিল", "বাদ", "বাদ দিন", "থাক", "থাক না", "না থাক", "শুরু থেকে", "reset", "restart");
const CANCEL_PHRASE = rx("বাতিল করুন|বাতিল করে দিন|অর্ডার বাতিল|cancel (it|order|my order)|order cancel|আর লাগবে না|লাগবে না");
export const wantsCancel = (text: string): boolean => CANCEL_WORDS.has(bare(text)) || CANCEL_PHRASE.test(normalize(text));

const HUMAN = rx("মানুষের সাথে|মানুষের সঙ্গে|মানুষ চাই|এজেন্ট|কাস্টমার ?কেয়ার|কাস্টমার সার্ভিস|কারো সাথে কথা|কারও সাথে কথা|কথা বলতে চাই|কথা বলব|কথা বলবো|ফোনে কথা|কল করুন|কল দিন|হিউম্যান|\\bhuman\\b|\\bagent\\b|real person|talk to (a |an )?(person|someone|human|agent)|speak (to|with) (a |an )?(person|someone|human|agent)|customer (care|service|support)|call me");
export const wantsHuman = (text: string): boolean => HUMAN.test(normalize(text));

const GREETING = rx("^(hi+|hello+|hey+|helo|hlw|assalamu|assalamualaikum|assalamu alaikum|salam|সালাম|আসসালামু|আসসালামুআলাইকুম|আসসালামু আলাইকুম|হ্যালো|হেলো|হাই|হ্যাল্লো|নমস্কার|good (morning|evening|afternoon)|কেমন আছেন)");
export const isGreeting = (text: string): boolean => GREETING.test(bare(text));

const DELIVERY_COST = rx("ডেলিভারি (চার্জ|ফি|খরচ|কস্ট)|ডেলিভারি চার্জ|শিপিং|কুরিয়ার চার্জ|delivery (charge|fee|cost|price)|shipping|courier charge");
export const asksDeliveryCost = (text: string): boolean => DELIVERY_COST.test(normalize(text));

/* ------------------------------------------------------------------ numbers */

const NUMBER_WORDS: [RegExp, number][] = [
  [rx("^(এক|একটি|একটা|একখানা|one|1pc)$"), 1],
  [rx("^(দুই|দুটি|দুটো|দুইটি|দুইটা|দু|two)$"), 2],
  [rx("^(তিন|তিনটি|তিনটা|three)$"), 3],
  [rx("^(চার|চারটি|চারটা|four)$"), 4],
  [rx("^(পাঁচ|পাঁচটি|পাঁচটা|পাচ|five)$"), 5],
];

/** A quantity from "2", "২", "২টি", "দুই", "2 pcs". Returns null when there is no number, and the number as typed otherwise (the caller checks the limit). */
export function parseQuantity(text: string): number | null {
  const t = bare(text);
  const digits = /^(\d{1,3})\s*(টি|টা|পিস|pcs|pc|ta|ti)?$/u.exec(t);
  if (digits) return Number(digits[1]);
  for (const [pattern, value] of NUMBER_WORDS) if (pattern.test(t)) return value;
  return null;
}

/** Which of the options the person meant: its number in the list ("2") or a word that matches exactly one value. */
export function parseChoice(text: string, values: string[]): number | null {
  const t = bare(text);
  if (!t) return null;
  const n = /^(\d{1,2})$/.exec(t);
  if (n) {
    const index = Number(n[1]) - 1;
    return index >= 0 && index < values.length ? index : null;
  }
  const normalized = values.map(bare);
  const exact = normalized.flatMap((v, i) => (v === t ? [i] : []));
  if (exact.length === 1) return exact[0];
  const contained = normalized.flatMap((v, i) => (v && (t.includes(v) || v.includes(t)) && t.length >= 1 ? [i] : []));
  return contained.length === 1 ? contained[0] : null;
}

/* ------------------------------------------------------------------ customer details */

/** A mobile number anywhere in the text ("আমার নম্বর 01712-345678"). */
export function findPhone(text: string): string | null {
  const direct = normalizeBdPhone(text);
  if (direct) return direct;
  const candidates = toAsciiDigits(text).match(/(?:\+?88)?[\s-]?0?1[3-9][\d\s-]{8,12}/g) ?? [];
  for (const candidate of candidates) {
    const phone = normalizeBdPhone(candidate);
    if (phone) return phone;
  }
  return null;
}

/** A name worth keeping: at least two letters and not a phone number or an order word. */
export function cleanName(text: string): string | null {
  const t = text.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (t.length < 2) return null;
  if (!/\p{L}.*\p{L}/u.test(t)) return null;
  if (/\d{5,}/.test(toAsciiDigits(t))) return null;
  return t;
}

export function cleanLine(text: string, min: number, max: number): string | null {
  const t = text.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return t.length >= min ? t : null;
}

/* ------------------------------------------------------------------ districts */

/** Bengali spellings of the 64 districts, keyed by the English name used everywhere else. Common alternative spellings are listed after the first. */
export const DISTRICTS_BN: Record<string, string[]> = {
  Barguna: ["বরগুনা"],
  Barishal: ["বরিশাল", "barisal"],
  Bhola: ["ভোলা"],
  Jhalokati: ["ঝালকাঠি", "ঝালকাটি", "jhalakathi", "jhalokathi"],
  Patuakhali: ["পটুয়াখালী"],
  Pirojpur: ["পিরোজপুর"],
  Bandarban: ["বান্দরবান"],
  Brahmanbaria: ["ব্রাহ্মণবাড়িয়া", "ব্রাহ্মণবাড়ীয়া", "bbaria", "b baria"],
  Chandpur: ["চাঁদপুর", "চাদপুর"],
  Chattogram: ["চট্টগ্রাম", "চিটাগাং", "চিটাগং", "chittagong", "ctg"],
  "Cox's Bazar": ["কক্সবাজার", "কক্স বাজার", "coxs bazar", "cox bazar", "coxbazar"],
  Cumilla: ["কুমিল্লা", "comilla"],
  Feni: ["ফেনী", "ফেনি"],
  Khagrachhari: ["খাগড়াছড়ি", "khagrachari", "khagrachhari"],
  Lakshmipur: ["লক্ষ্মীপুর", "লক্ষীপুর", "laxmipur", "lakshmipur"],
  Noakhali: ["নোয়াখালী", "নোয়াখালি"],
  Rangamati: ["রাঙ্গামাটি", "রাঙামাটি", "rangamati"],
  Dhaka: ["ঢাকা", "dacca"],
  Faridpur: ["ফরিদপুর"],
  Gazipur: ["গাজীপুর", "গাজিপুর"],
  Gopalganj: ["গোপালগঞ্জ"],
  Kishoreganj: ["কিশোরগঞ্জ"],
  Madaripur: ["মাদারীপুর", "মাদারিপুর"],
  Manikganj: ["মানিকগঞ্জ"],
  Munshiganj: ["মুন্সিগঞ্জ", "মুন্সীগঞ্জ"],
  Narayanganj: ["নারায়ণগঞ্জ", "নারায়নগঞ্জ"],
  Narsingdi: ["নরসিংদী", "নরসিংদি"],
  Rajbari: ["রাজবাড়ী", "রাজবাড়ি"],
  Shariatpur: ["শরীয়তপুর", "শরিয়তপুর"],
  Tangail: ["টাঙ্গাইল", "টাংগাইল"],
  Bagerhat: ["বাগেরহাট"],
  Chuadanga: ["চুয়াডাঙ্গা", "চুয়াডাংগা"],
  Jashore: ["যশোর", "jessore"],
  Jhenaidah: ["ঝিনাইদহ", "jhenidah"],
  Khulna: ["খুলনা"],
  Kushtia: ["কুষ্টিয়া"],
  Magura: ["মাগুরা"],
  Meherpur: ["মেহেরপুর"],
  Narail: ["নড়াইল"],
  Satkhira: ["সাতক্ষীরা"],
  Jamalpur: ["জামালপুর"],
  Mymensingh: ["ময়মনসিংহ", "ময়মনসিং"],
  Netrokona: ["নেত্রকোণা", "নেত্রকোনা", "netrakona"],
  Sherpur: ["শেরপুর"],
  Bogura: ["বগুড়া", "bogra"],
  Chapainawabganj: ["চাঁপাইনবাবগঞ্জ", "চাপাইনবাবগঞ্জ", "chapai nawabganj", "chapainababganj"],
  Joypurhat: ["জয়পুরহাট", "joypurhat", "jaipurhat"],
  Naogaon: ["নওগাঁ", "নওগা"],
  Natore: ["নাটোর"],
  Pabna: ["পাবনা"],
  Rajshahi: ["রাজশাহী"],
  Sirajganj: ["সিরাজগঞ্জ"],
  Dinajpur: ["দিনাজপুর"],
  Gaibandha: ["গাইবান্ধা"],
  Kurigram: ["কুড়িগ্রাম"],
  Lalmonirhat: ["লালমনিরহাট"],
  Nilphamari: ["নীলফামারী", "নীলফামারি"],
  Panchagarh: ["পঞ্চগড়"],
  Rangpur: ["রংপুর"],
  Thakurgaon: ["ঠাকুরগাঁও", "ঠাকুরগাঁ"],
  Habiganj: ["হবিগঞ্জ", "hobiganj"],
  Moulvibazar: ["মৌলভীবাজার", "মৌলভি বাজার", "moulvi bazar", "maulvibazar"],
  Sunamganj: ["সুনামগঞ্জ"],
  Sylhet: ["সিলেট"],
};

interface Spelling {
  text: string;
  district: string;
}

const SPELLINGS: Spelling[] = Object.entries(DISTRICTS_BN)
  .flatMap(([district, names]) => [district, ...names].map((text) => ({ text: bare(text.replace(/'/g, "")), district })))
  .sort((a, b) => b.text.length - a.text.length);

/**
 * The district a customer named, in English as the shop spells it (so the shipping fee and the order form can use it), or null.
 * Looks for a whole word, so "dhakaya" or a street called "Rajshahi Road" in an address is the only way to be fooled;
 * the bot asks for the district by itself and the confirmation screen shows it back, so a wrong guess is caught.
 */
export function detectDistrict(text: string): { name: string; division: string } | null {
  const exact = findDistrict(text);
  if (exact) return exact;
  const t = ` ${bare(text.replace(/'/g, ""))} `;
  for (const spelling of SPELLINGS) {
    if (!spelling.text) continue;
    const bengali = /[^\u0000-\u007F]/.test(spelling.text);
    // Bengali: also accept the usual endings ("ঢাকায়", "ঢাকার", "ঢাকাতে"); English: a whole word.
    const hit = bengali ? new RegExp(`(^| )${spelling.text}(য়|য়|র|তে|ে|ের)?( |$)`, "u").test(t.trim()) || t.includes(` ${spelling.text} `) : t.includes(` ${spelling.text} `);
    if (hit) return findDistrict(spelling.district);
  }
  return null;
}

export const ALL_DISTRICT_NAMES: string[] = DIVISIONS.flatMap((d) => d.districts);

/* ------------------------------------------------------------------ finding a product in what was typed */

const STOP = wordSet(
  "দাম", "দর", "কত", "কতো", "টাকা", "আছে", "আছেকি", "কি", "কী", "এটা", "এটার", "এইটা", "এই", "ওই", "পণ্য", "পণ্যটি", "পণ্যের", "প্রোডাক্ট", "product", "price", "koto", "kto", "available", "stock", "ache", "achhe",
  "order", "অর্ডার", "করতে", "চাই", "নিতে", "কিনতে", "জানতে", "জানান", "প্লিজ", "please", "pls", "size", "সাইজ", "কালার", "color", "colour", "আমি", "আমার", "লাগবে", "দিন", "দেন", "বলুন", "ভাই", "আপু", "ভাইয়া", "the", "this", "that", "is", "are", "of", "for", "and", "how", "much", "what", "have", "you", "hi", "hello", "stock", "link", "লিংক", "ডেলিভারি", "delivery",
  // Question filler that carries no product meaning ("কি কি ধরনের X পাওয়া যাবে", "X-এর variant আছে, এবং আর কী").
  "কোড", "code", "id", "আইডি", "নম্বর", "নং", "variant", "variants", "ভ্যারিয়েন্ট", "এবং", "আর", "আরও", "আরো", "অন্য", "অন্যান্য", "ধরনের", "ধরণের", "দরনের", "ধরন", "ধরণ", "ব্র্যান্ডের", "ব্যান্ডের", "ব্র্যান্ড", "ব্যান্ড", "brand",
  "পাওয়া", "যাবে", "যায়", "পাব", "পাবো", "পাবেন", "কোন", "কোনো", "কেমন", "সব", "সবগুলো", "দেখান", "দেখাও", "দেখি", "show", "list", "কিছু", "আছেন", "হবে", "আপনাদের", "তোমার", "কাছে", "আপনার", "তোমাদের", "আপনাদের",
);

/**
 * Customers write product kinds in Bengali ("ব্লেন্ডার", "কেটলি") while the shop's product names are mostly English, so a Bengali
 * word is turned into the English word that appears in names. Add a line here when customers ask for something that is not found.
 * A value with a space ("air fryer") becomes two search words.
 */
export const PRODUCT_TERMS: Record<string, string> = {
  ব্লেন্ডার: "blender", গ্রাইন্ডার: "grinder", মিক্সার: "mixer", কেটলি: "kettle", কুকার: "cooker", ওভেন: "oven", এয়ারফ্রায়ার: "air fryer", ফ্রায়ার: "fryer", আয়রন: "iron", ইস্ত্রি: "iron", ইস্ত্রী: "iron",
  ফ্যান: "fan", হিটার: "heater", লাইট: "light", বাতি: "light", ল্যাম্প: "lamp", টর্চ: "torch", ঘড়ি: "watch", স্মার্টওয়াচ: "smartwatch", ওয়াচ: "watch",
  হেডফোন: "headphone", ইয়ারফোন: "earphone", ইয়ারবাড: "earbuds", ইয়ারবাডস: "earbuds", স্পিকার: "speaker", চার্জার: "charger", ক্যাবল: "cable", কেবল: "cable", পাওয়ারব্যাংক: "power bank", মোবাইল: "mobile", ফোন: "phone", কভার: "cover", কেস: "case",
  মাউস: "mouse", কীবোর্ড: "keyboard", ক্যামেরা: "camera", ট্রিমার: "trimmer", শেভার: "shaver", ড্রায়ার: "dryer", স্ট্রেইটনার: "straightener", স্ট্রেটনার: "straightener",
  গেঞ্জি: "shirt", শার্ট: "shirt", পোলো: "polo", প্যান্ট: "pant", জিন্স: "jeans", পাঞ্জাবি: "panjabi", শাড়ি: "saree", থ্রিপিস: "three piece", জুতা: "shoe", জুতো: "shoe", স্যান্ডেল: "sandal", স্যান্ডেলস: "sandal", ব্যাগ: "bag", ব্যাকপ্যাক: "backpack", চশমা: "glasses", সানগ্লাস: "sunglass", মোজা: "socks",
  বোতল: "bottle", ফ্লাস্ক: "flask", মগ: "mug", বক্স: "box", মেশিন: "machine", সেট: "set", খেলনা: "toy", ঝুড়ি: "basket", তোয়ালে: "towel", বালিশ: "pillow", চাদর: "bedsheet", পর্দা: "curtain",
};

const TERMS = new Map(Object.entries(PRODUCT_TERMS).map(([bn, en]) => [bare(bn), en]));
/** Endings Bengali adds to a noun ("কেটলিগুলো", "ব্লেন্ডারের", "গেঞ্জিটা"), longest first. */
const ENDINGS = ["গুলো", "গুলি", "গুলা", "গুলোর", "টি", "টা", "ের", "র", "কে", "ও"].map(bare);

/** The English word to look for when a Bengali product word is known ("কেটলি" -> "kettle"; "এয়ারফ্রায়ার" -> "air fryer"); the word itself otherwise. */
export function englishTerm(word: string): string {
  const direct = TERMS.get(word);
  if (direct) return direct;
  for (const ending of ENDINGS) {
    if (word.length > ending.length + 1 && word.endsWith(ending)) {
      const hit = TERMS.get(word.slice(0, -ending.length));
      if (hit) return hit;
    }
  }
  return word;
}

export interface ProductRef {
  slug: string | null;
  code: string | null;
  /** Words that may be part of the product's name, as typed. */
  words: string[];
  /** The same words one for one, with a known Bengali kind turned into the English word names usually hold ("কেটলি" -> "kettle"). */
  english: string[];
}

/** A product code written only with digits, as in the shop's own links (".../bajaj-electric-kettle-2-liter-3913"): "3913 কোড", "code 3913", "৩৯১৩". */
function numericCode(text: string): string | null {
  const t = bare(text);
  const alone = /^(\d{3,8})$/.exec(t);
  if (alone) return alone[1];
  const labelled = /(?:কোড|code|id|আইডি|নম্বর|নং)\s*[:#-]?\s*(\d{3,8})(?!\d)|(?<!\d)(\d{3,8})\s*(?:নম্বর|নং)?\s*(?:কোড|code|এর কোড|নম্বর পণ্য)/iu.exec(t);
  return labelled ? (labelled[1] ?? labelled[2] ?? null) : null;
}

/** What the text says about a product: the slug from a link to the shop, a product code, and the words that may be part of its name. */
export function extractProductRef(text: string): ProductRef {
  const slugMatch = /\/product\/([A-Za-z0-9%_\u0980-\u09FF.-]{2,120})/u.exec(text);
  let slug: string | null = null;
  if (slugMatch) {
    try {
      slug = decodeURIComponent(slugMatch[1]).toLowerCase();
    } catch {
      slug = slugMatch[1].toLowerCase();
    }
  }
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, " ");
  const codeMatch = /(?:^|[^A-Za-z0-9])([A-Za-z]{1,6}[-_]?\d{2,8}|\d{2,8}[-_][A-Za-z]{1,4})(?![A-Za-z0-9])/.exec(toAsciiDigits(withoutUrls));
  const words = bare(withoutUrls)
    .split(" ")
    .filter((w) => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w))
    .slice(0, 4)
    .map((w) => w.slice(0, 40));
  return { slug, code: codeMatch ? codeMatch[1] : numericCode(withoutUrls), words, english: words.map(englishTerm) };
}
