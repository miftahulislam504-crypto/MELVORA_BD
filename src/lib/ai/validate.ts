/**
 * Output checks for AI text. Free models make mistakes, so nothing they write is used until it passes these checks:
 * valid JSON in the expected shape, mostly Bengali letters, the price and other numbers exactly as given, no emoji.
 * Pure functions, no network.
 */

export interface JsonSchema {
  type: "object" | "string" | "number" | "integer" | "boolean" | "array";
  properties?: Record<string, JsonSchema>;
  required?: string[];
  enum?: (string | number)[];
  items?: JsonSchema;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  maxItems?: number;
}

export interface OutputSpec {
  /** Expect a JSON object in this shape (a ```json fence around it is tolerated). */
  json?: JsonSchema;
  minChars?: number;
  maxChars?: number;
  /** Smallest share of Bengali letters among all letters, 0 to 1. URLs, #hashtags and `allowLatin` words are not counted. */
  bengaliMinRatio?: number;
  /** Latin words that may stay as they are (brand and product names). */
  allowLatin?: string[];
  /** `required` numbers must appear, and no number outside `required` + `allowed` may appear. Bengali digits count as the same number. */
  numbers?: { required: string[]; allowed: string[] };
  /** Emoji are rejected unless this is false. */
  allowEmoji?: boolean;
  /** Phrases (any letter case) that must not appear. */
  forbid?: string[];
  /** Extra check on the parsed JSON (field by field rules the schema cannot say). Returns the problem, or null when fine. */
  check?: (value: unknown) => string | null;
}

export type Verdict = { ok: true; text: string; value: unknown } | { ok: false; reason: string };

const BENGALI_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Bengali digits to 0-9. */
export function normalizeDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String(BENGALI_DIGITS.indexOf(d)));
}

const URL_RE = /https?:\/\/\S+/gi;

/** Every number in the text as a plain string ("1,299" and "১২৯৯" both give "1299"). URLs are ignored. */
export function extractNumbers(text: string): string[] {
  const clean = normalizeDigits(text.replace(URL_RE, " "));
  return (clean.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.0+$/, ""));
}

const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u20E3/u;

export const hasEmoji = (text: string): boolean => EMOJI_RE.test(text);

/** Share of Bengali letters among all letters, after removing URLs, #hashtags and the allowed Latin words. Null when there are no letters. */
export function bengaliRatio(text: string, allowLatin: string[] = []): number | null {
  let t = text.replace(URL_RE, " ").replace(/#\S+/g, " ");
  for (const word of allowLatin) {
    const w = word.trim();
    if (w) t = t.split(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")).join(" ");
  }
  let bengali = 0;
  let other = 0;
  for (const ch of t) {
    if (/[\u0980-\u09FF]/.test(ch)) {
      if (!/[০-৯]/.test(ch) && ch !== "৳") bengali++;
    } else if (/\p{L}/u.test(ch)) other++;
  }
  return bengali + other === 0 ? null : bengali / (bengali + other);
}

function stripFence(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : raw).trim();
}

/** Parse the first JSON object in the text. */
export function parseJsonObject(raw: string): { ok: true; value: Record<string, unknown> } | { ok: false; reason: string } {
  const text = stripFence(raw);
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return { ok: false, reason: "no JSON object in the answer" };
  try {
    const value = JSON.parse(text.slice(start, end + 1));
    return typeof value === "object" && value !== null && !Array.isArray(value) ? { ok: true, value } : { ok: false, reason: "the JSON is not an object" };
  } catch {
    return { ok: false, reason: "the JSON could not be parsed" };
  }
}

/** Check a value against the small schema subset above. Returns the first problem or null. */
export function checkSchema(value: unknown, schema: JsonSchema, path = "$"): string | null {
  switch (schema.type) {
    case "object": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) return `${path} must be an object`;
      const obj = value as Record<string, unknown>;
      for (const key of schema.required ?? []) if (!(key in obj)) return `${path}.${key} is missing`;
      for (const [key, sub] of Object.entries(schema.properties ?? {})) {
        if (key in obj) {
          const problem = checkSchema(obj[key], sub, `${path}.${key}`);
          if (problem) return problem;
        }
      }
      return null;
    }
    case "array": {
      if (!Array.isArray(value)) return `${path} must be a list`;
      if (schema.maxItems !== undefined && value.length > schema.maxItems) return `${path} has too many items`;
      for (let i = 0; i < value.length; i++) {
        const problem = schema.items ? checkSchema(value[i], schema.items, `${path}[${i}]`) : null;
        if (problem) return problem;
      }
      return null;
    }
    case "string": {
      if (typeof value !== "string") return `${path} must be text`;
      if (schema.enum && !schema.enum.includes(value)) return `${path} must be one of ${schema.enum.join(", ")}`;
      if (schema.minLength !== undefined && value.length < schema.minLength) return `${path} is too short`;
      if (schema.maxLength !== undefined && value.length > schema.maxLength) return `${path} is too long`;
      return null;
    }
    case "number":
    case "integer": {
      if (typeof value !== "number" || !Number.isFinite(value)) return `${path} must be a number`;
      if (schema.type === "integer" && !Number.isInteger(value)) return `${path} must be a whole number`;
      if (schema.enum && !schema.enum.includes(value)) return `${path} must be one of ${schema.enum.join(", ")}`;
      if (schema.minimum !== undefined && value < schema.minimum) return `${path} is too small`;
      if (schema.maximum !== undefined && value > schema.maximum) return `${path} is too large`;
      return null;
    }
    case "boolean":
      return typeof value === "boolean" ? null : `${path} must be true or false`;
  }
}

/** Strings inside the JSON that are free text (not fixed choices). Those get the language, number and emoji checks. */
function freeTextOf(value: unknown, schema: JsonSchema): string[] {
  if (schema.type === "string") return typeof value === "string" && !schema.enum ? [value] : [];
  if (schema.type === "object" && typeof value === "object" && value !== null) {
    return Object.entries(schema.properties ?? {}).flatMap(([key, sub]) => freeTextOf((value as Record<string, unknown>)[key], sub));
  }
  if (schema.type === "array" && Array.isArray(value) && schema.items) return value.flatMap((item) => freeTextOf(item, schema.items as JsonSchema));
  return [];
}

/** Remove reasoning blocks some models print before the answer, and trim. */
export function cleanModelText(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<\/?think>/gi, "").trim();
}

export function validateOutput(raw: string, spec: OutputSpec): Verdict {
  const text = cleanModelText(raw);
  if (!text) return { ok: false, reason: "empty answer" };

  let value: unknown = text;
  let freeText: string[] = [text];
  if (spec.json) {
    const parsed = parseJsonObject(text);
    if (!parsed.ok) return { ok: false, reason: parsed.reason };
    const problem = checkSchema(parsed.value, spec.json);
    if (problem) return { ok: false, reason: `wrong JSON shape: ${problem}` };
    value = parsed.value;
    freeText = freeTextOf(parsed.value, spec.json);
    if (spec.check) {
      let extra: string | null;
      try {
        extra = spec.check(parsed.value);
      } catch {
        extra = "the answer could not be checked";
      }
      if (extra) return { ok: false, reason: extra };
    }
  } else {
    if (spec.minChars !== undefined && text.length < spec.minChars) return { ok: false, reason: "answer too short" };
    if (spec.maxChars !== undefined && text.length > spec.maxChars) return { ok: false, reason: "answer too long" };
  }

  const joined = freeText.join("\n");
  if (!spec.allowEmoji && hasEmoji(joined)) return { ok: false, reason: "contains an emoji" };

  const lower = joined.toLowerCase();
  for (const phrase of spec.forbid ?? []) {
    if (phrase && lower.includes(phrase.toLowerCase())) return { ok: false, reason: `contains a forbidden phrase (${phrase})` };
  }

  if (spec.bengaliMinRatio !== undefined && joined.trim()) {
    const ratio = bengaliRatio(joined, spec.allowLatin);
    if (ratio === null || ratio < spec.bengaliMinRatio) {
      return { ok: false, reason: `not enough Bengali (${ratio === null ? "no letters" : `${Math.round(ratio * 100)}%`}, needs ${Math.round(spec.bengaliMinRatio * 100)}%)` };
    }
  }

  if (spec.numbers) {
    const found = new Set(extractNumbers(joined));
    const required = spec.numbers.required.flatMap(extractNumbers);
    const allowed = new Set([...required, ...spec.numbers.allowed.flatMap(extractNumbers)]);
    for (const n of required) if (!found.has(n)) return { ok: false, reason: `the number ${n} is missing` };
    for (const n of found) if (!allowed.has(n)) return { ok: false, reason: `the number ${n} was not in the facts` };
  }

  return { ok: true, text, value };
}
