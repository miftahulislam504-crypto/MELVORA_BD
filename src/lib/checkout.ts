import { findDistrict } from "./districts";
import { normalizeBdPhone } from "./phone";

/** Validation for the checkout form and the account page. Runs in the browser (instant feedback) and on the server (the real check). */

export type CheckoutField = "name" | "phone" | "email" | "district" | "area" | "address" | "notes";
export type FieldErrors = Partial<Record<CheckoutField, string>>;

export interface CheckoutValues {
  name: string;
  phone: string;
  email: string | null;
  district: string;
  division: string;
  area: string;
  address: string;
  notes: string | null;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

export const PHONE_HINT = "Enter an 11-digit mobile number, like 01712345678.";

/** Strip control characters, collapse whitespace, trim. Anything that is not text becomes an empty string. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function readName(raw: unknown, errors: FieldErrors): string {
  const name = cleanText(raw, 80);
  if (name.length < 2) errors.name = "Enter your full name.";
  return name;
}

function readPhone(raw: unknown, errors: FieldErrors): string {
  const phone = normalizeBdPhone(typeof raw === "string" ? raw : "");
  if (!phone) errors.phone = PHONE_HINT;
  return phone ?? "";
}

function readEmail(raw: unknown, errors: FieldErrors): string | null {
  const email = cleanText(raw, 120).toLowerCase();
  if (!email) return null;
  if (!EMAIL.test(email)) {
    errors.email = "Enter a valid email address, or leave it empty.";
    return null;
  }
  return email;
}

function readAddress(input: Record<string, unknown>, errors: FieldErrors) {
  const district = findDistrict(typeof input.district === "string" ? input.district : "");
  if (!district) errors.district = "Choose your district.";
  const area = cleanText(input.area, 60);
  if (area.length < 2) errors.area = "Enter your thana or upazila.";
  const address = cleanText(input.address, 250);
  if (address.length < 5) errors.address = "Enter your full address (house, road, village or area).";
  return { district: district?.name ?? "", division: district?.division ?? "", area, address };
}

const asRecord = (raw: unknown): Record<string, unknown> => (typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});

export function validateCheckout(raw: unknown): Validation<CheckoutValues> {
  const input = asRecord(raw);
  const errors: FieldErrors = {};
  const name = readName(input.name, errors);
  const phone = readPhone(input.phone, errors);
  const email = readEmail(input.email, errors);
  const address = readAddress(input, errors);
  const notes = cleanText(input.notes, 300) || null;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, phone, email, ...address, notes } };
}

export interface ProfileValues {
  name: string;
  phone: string;
  /** Present only when the customer filled in at least one address field. */
  address: { district: string; division: string; area: string; address: string } | null;
}

/** Account page: name and phone are required; the saved address is all-or-nothing. */
export function validateProfile(raw: unknown): Validation<ProfileValues> {
  const input = asRecord(raw);
  const errors: FieldErrors = {};
  const name = readName(input.name, errors);
  const phone = readPhone(input.phone, errors);

  const anyAddress = ["district", "area", "address"].some((key) => cleanText(input[key], 250) !== "");
  let address: ProfileValues["address"] = null;
  if (anyAddress) {
    const parsed = readAddress(input, errors);
    address = { district: parsed.district, division: parsed.division, area: parsed.area, address: parsed.address };
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, phone, address } };
}
