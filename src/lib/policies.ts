import rawConfig from "../../config/policies.json";

/**
 * The facts the policy pages state, read from config/policies.json (fees come from config/shipping.json).
 * Every value is checked; a missing or invalid one falls back to the default below, so a typo can never break a page.
 */

export interface PolicyConfig {
  /** The owner has read the five pages and agrees with them. The launch check refuses to pass until this is true. */
  confirmedByOwner: boolean;
  /** YYYY-MM-DD */
  lastUpdated: string;
  contact: { phone: string; whatsapp: string; email: string; facebookUrl: string; address: string };
  delivery: { insideDhaka: string; outsideDhaka: string; unreachableAttempts: number };
  returns: { windowDays: number; changeOfMind: boolean; refundDays: number };
}

export const DEFAULT_POLICY: PolicyConfig = {
  confirmedByOwner: false,
  lastUpdated: "2026-11-10",
  contact: { phone: "", whatsapp: "", email: "", facebookUrl: "", address: "" },
  delivery: { insideDhaka: "2 to 4 working days", outsideDhaka: "3 to 7 working days", unreachableAttempts: 3 },
  returns: { windowDays: 3, changeOfMind: false, refundDays: 7 },
};

/**
 * How long customer data is kept. The database clean-up (supabase/migrations/0009_hardening.sql, automation/bot/run.ts)
 * must match these numbers: the Privacy Policy states them and src/lib/policies.test.ts compares them with the SQL.
 */
export const RETENTION = { botDays: 60, aiLogDays: 30, rateLimitHours: 24 } as const;

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const text = (v: unknown, fallback: string, max = 200): string => (typeof v === "string" && v.trim().length > 0 && v.trim().length <= max ? v.trim() : fallback);
/** Empty is allowed here: an empty contact field means "not set", and the page leaves it out. */
const optionalText = (v: unknown, max = 200): string => (typeof v === "string" && v.trim().length <= max ? v.trim() : "");
const whole = (v: unknown, fallback: number, min: number, max: number): number => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : fallback);

const PHONE = /^\+?[0-9][0-9 -]{5,18}[0-9]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const validPhone = (v: unknown): string => {
  const s = optionalText(v, 24);
  return PHONE.test(s) ? s : "";
};
const validEmail = (v: unknown): string => {
  const s = optionalText(v, 120);
  return EMAIL.test(s) ? s : "";
};
const validUrl = (v: unknown): string => {
  const s = optionalText(v, 200);
  try {
    return new URL(s).protocol === "https:" ? s : "";
  } catch {
    return "";
  }
};

export function readPolicyConfig(value: unknown): PolicyConfig {
  const v = rec(value);
  const contact = rec(v.contact);
  const delivery = rec(v.delivery);
  const returns = rec(v.returns);
  const date = typeof v.lastUpdated === "string" && DATE.test(v.lastUpdated) && !Number.isNaN(Date.parse(v.lastUpdated)) ? v.lastUpdated : DEFAULT_POLICY.lastUpdated;
  return {
    confirmedByOwner: v.confirmedByOwner === true,
    lastUpdated: date,
    contact: {
      phone: validPhone(contact.phone),
      whatsapp: validPhone(contact.whatsapp),
      email: validEmail(contact.email),
      facebookUrl: validUrl(contact.facebookUrl),
      address: optionalText(contact.address, 300),
    },
    delivery: {
      insideDhaka: text(delivery.insideDhaka, DEFAULT_POLICY.delivery.insideDhaka, 60),
      outsideDhaka: text(delivery.outsideDhaka, DEFAULT_POLICY.delivery.outsideDhaka, 60),
      unreachableAttempts: whole(delivery.unreachableAttempts, DEFAULT_POLICY.delivery.unreachableAttempts, 1, 10),
    },
    returns: {
      windowDays: whole(returns.windowDays, DEFAULT_POLICY.returns.windowDays, 1, 30),
      changeOfMind: returns.changeOfMind === true,
      refundDays: whole(returns.refundDays, DEFAULT_POLICY.returns.refundDays, 1, 60),
    },
  };
}

export const policyConfig: PolicyConfig = readPolicyConfig(rawConfig);

export interface ContactLine {
  label: string;
  value: string;
  /** Link for phone, WhatsApp, email and Facebook; none for the address. */
  href: string | null;
}

/** Only the contact details that are filled in, in a fixed order. */
export function contactLines(contact: PolicyConfig["contact"] = policyConfig.contact): ContactLine[] {
  const lines: ContactLine[] = [];
  if (contact.phone) lines.push({ label: "Phone", value: contact.phone, href: `tel:${contact.phone.replace(/[^\d+]/g, "")}` });
  if (contact.whatsapp) lines.push({ label: "WhatsApp", value: contact.whatsapp, href: `https://wa.me/${contact.whatsapp.replace(/\D/g, "")}` });
  if (contact.email) lines.push({ label: "Email", value: contact.email, href: `mailto:${contact.email}` });
  if (contact.facebookUrl) lines.push({ label: "Facebook Page", value: contact.facebookUrl.replace(/^https:\/\//, ""), href: contact.facebookUrl });
  if (contact.address) lines.push({ label: "Address", value: contact.address, href: null });
  return lines;
}

/** At least one way for a customer to reach the shop is set. */
export const hasContact = (contact: PolicyConfig["contact"] = policyConfig.contact): boolean => contactLines(contact).length > 0;

export const POLICY_PAGES = [
  { href: "/delivery", label: "Delivery policy" },
  { href: "/returns", label: "Return policy" },
  { href: "/refund", label: "Refund policy" },
  { href: "/privacy", label: "Privacy policy" },
  { href: "/terms", label: "Terms of service" },
] as const;
