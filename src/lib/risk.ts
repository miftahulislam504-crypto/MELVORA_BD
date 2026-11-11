/** Warning signs that create_order (supabase/migrations/0010_security.sql) puts on an order. They never stop an order; they only tell the admin to look twice. */

export const RISK_SHORT: Record<string, string> = {
  past_cancelled: "Past cancellations",
  many_today: "Many orders today",
  address_shared: "Shared address",
};

export const RISK_LABEL: Record<string, string> = {
  past_cancelled: "Two or more earlier orders from this number were cancelled or returned",
  many_today: "This is the fourth order or more from this number in 24 hours",
  address_shared: "This address was used with two or more other phone numbers in the last 14 days",
};

/** The known flags in a database value, in the order stored. Anything unknown is dropped. */
export function parseRiskFlags(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v in RISK_LABEL) : [];
}
