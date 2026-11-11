/** Operating settings (Admin > Settings), stored as one row in app_settings under the key "ops". */

export interface OpsSettings {
  /** Hide a product after this many days out of stock. 0 = at once, null = never. */
  autoHideDays: number | null;
  pendingHours: number;
  confirmedHours: number;
  supplierHours: number;
  shippedHours: number;
}

/** Used for anything missing in the database. */
export const DEFAULT_OPS: OpsSettings = { autoHideDays: 3, pendingHours: 12, confirmedHours: 24, supplierHours: 72, shippedHours: 168 };

const whole = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

/** The stored row to settings, field by field falling back to the default. */
export function parseOpsSettings(raw: unknown): OpsSettings {
  const v = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    autoHideDays: v.auto_hide_days === null ? null : (whole(v.auto_hide_days, 0, 90) ?? DEFAULT_OPS.autoHideDays),
    pendingHours: whole(v.pending_hours, 1, 720) ?? DEFAULT_OPS.pendingHours,
    confirmedHours: whole(v.confirmed_hours, 1, 720) ?? DEFAULT_OPS.confirmedHours,
    supplierHours: whole(v.supplier_hours, 1, 720) ?? DEFAULT_OPS.supplierHours,
    shippedHours: whole(v.shipped_hours, 1, 720) ?? DEFAULT_OPS.shippedHours,
  };
}

export type OpsErrors = Partial<Record<keyof OpsSettings, string>>;

/** Strict check of what the admin typed. Every problem is reported, nothing is silently corrected. */
export function validateOpsSettings(raw: unknown): { ok: true; value: OpsSettings } | { ok: false; errors: OpsErrors } {
  const v = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const errors: OpsErrors = {};
  const hours = (key: keyof OpsSettings): number => {
    const n = whole(v[key], 1, 720);
    if (n === null) errors[key] = "Enter a whole number of hours from 1 to 720.";
    return n ?? 0;
  };
  let autoHideDays: number | null = null;
  if (v.autoHideDays !== null) {
    autoHideDays = whole(v.autoHideDays, 0, 90);
    if (autoHideDays === null) errors.autoHideDays = "Enter a whole number of days from 0 to 90, or switch it off.";
  }
  const value: OpsSettings = { autoHideDays, pendingHours: hours("pendingHours"), confirmedHours: hours("confirmedHours"), supplierHours: hours("supplierHours"), shippedHours: hours("shippedHours") };
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };
}

/** Settings to the stored row. */
export const toStoredOps = (s: OpsSettings) => ({ auto_hide_days: s.autoHideDays, pending_hours: s.pendingHours, confirmed_hours: s.confirmedHours, supplier_hours: s.supplierHours, shipped_hours: s.shippedHours });
