import { normalizeBdPhone } from "./phone";

/** The list of phone numbers, names and addresses the shop refuses orders from (table blocked_contacts, migration 0010). */

export const BLOCK_KINDS = ["phone", "name", "address"] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

export const KIND_LABEL: Record<BlockKind, string> = { phone: "Phone number", name: "Name contains", address: "Address contains" };

export interface BlockedContact {
  id: number;
  kind: BlockKind;
  value: string;
  reason: string | null;
  active: boolean;
  hits: number;
  lastHitAt: string | null;
  createdAt: string;
}

export const BLOCK_SELECT = "id, kind, value, reason, active, hits, last_hit_at, created_at";

export type ParsedBlock = { ok: true; kind: BlockKind; value: string; matchValue: string; reason: string | null } | { ok: false; message: string };

const MIN_TEXT = 4;
const MAX_TEXT = 120;
const MAX_REASON = 200;

export function parseBlockInput(body: unknown): ParsedBlock {
  const b = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const kind = BLOCK_KINDS.find((k) => k === b.kind);
  if (!kind) return { ok: false, message: "Choose what to block: a phone number, a name or an address." };
  const raw = typeof b.value === "string" ? b.value.trim() : "";
  const reasonRaw = typeof b.reason === "string" ? b.reason.trim().replace(/\s+/g, " ") : "";
  if (reasonRaw.length > MAX_REASON) return { ok: false, message: `The reason can be at most ${MAX_REASON} characters.` };
  const reason = reasonRaw || null;

  if (kind === "phone") {
    const phone = normalizeBdPhone(raw);
    if (!phone) return { ok: false, message: "Enter a valid Bangladesh mobile number, for example 01712345678." };
    return { ok: true, kind, value: phone, matchValue: phone, reason };
  }

  const text = raw.replace(/\s+/g, " ");
  if (text.length < MIN_TEXT) return { ok: false, message: `Enter at least ${MIN_TEXT} characters. A shorter piece of text could block real customers.` };
  if (text.length > MAX_TEXT) return { ok: false, message: `Enter at most ${MAX_TEXT} characters.` };
  return { ok: true, kind, value: text, matchValue: text.toLowerCase(), reason };
}

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function toBlockedContact(raw: unknown): BlockedContact | null {
  const r = rec(raw);
  const kind = BLOCK_KINDS.find((k) => k === r.kind);
  const id = Number(r.id);
  if (!kind || !Number.isFinite(id) || typeof r.value !== "string") return null;
  return {
    id,
    kind,
    value: r.value,
    reason: typeof r.reason === "string" && r.reason ? r.reason : null,
    active: r.active === true,
    hits: Number.isFinite(Number(r.hits)) ? Number(r.hits) : 0,
    lastHitAt: typeof r.last_hit_at === "string" ? r.last_hit_at : null,
    createdAt: typeof r.created_at === "string" ? r.created_at : "",
  };
}

/** The id in /api/admin/blocklist/<id>, or null. */
export function parseBlockId(value: string): number | null {
  return /^\d{1,12}$/.test(value) ? Number(value) : null;
}
