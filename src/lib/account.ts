import "server-only";
import type { AccountData } from "./account-types";
import type { ProfileValues } from "./checkout";
import { bearerToken } from "./http";
import { ORDER_SELECT, toTrackedOrder } from "./order-view";
import { getAdminClient } from "./supabase";

export interface AuthUser {
  id: string;
  email: string | null;
  name: string | null;
}

export interface CustomerRow {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
}

/** The signed-in user behind a request, checked with Supabase. Null for guests, bad tokens and expired sessions. */
export async function getAuthUser(request: Request): Promise<AuthUser | null> {
  const token = bearerToken(request);
  if (!token) return null;
  try {
    const { data, error } = await getAdminClient().auth.getUser(token);
    if (error || !data.user) return null;
    const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
    return { id: data.user.id, email: data.user.email ?? null, name: typeof meta.full_name === "string" ? meta.full_name : null };
  } catch {
    return null;
  }
}

const CUSTOMER_COLS = "id, full_name, phone, email";

/** The customer row for an auth user, created on first use. */
export async function ensureCustomer(user: AuthUser): Promise<CustomerRow | null> {
  const db = getAdminClient();
  const find = async () => {
    const { data } = await db.from("customers").select(CUSTOMER_COLS).eq("auth_user_id", user.id).maybeSingle();
    return (data as CustomerRow | null) ?? null;
  };
  const existing = await find();
  if (existing) return existing;
  const { data, error } = await db.from("customers").insert({ auth_user_id: user.id, email: user.email, full_name: user.name }).select(CUSTOMER_COLS).single();
  if (error) return find(); // two requests created it at the same moment
  return data as CustomerRow;
}

interface AddressRow {
  id: string;
  district: string | null;
  area: string | null;
  address_line: string;
}

export async function loadAccount(user: AuthUser, customer: CustomerRow): Promise<AccountData> {
  const db = getAdminClient();
  const [address, orders] = await Promise.all([
    db.from("addresses").select("id, district, area, address_line").eq("customer_id", customer.id).eq("is_default", true).limit(1),
    db.from("orders").select(ORDER_SELECT).eq("customer_id", customer.id).order("created_at", { ascending: false }).limit(30),
  ]);
  const saved = ((address.data ?? []) as unknown as AddressRow[])[0];
  return {
    profile: {
      name: customer.full_name ?? "",
      phone: customer.phone ?? "",
      email: customer.email ?? user.email ?? "",
      district: saved?.district ?? "",
      area: saved?.area ?? "",
      address: saved?.address_line ?? "",
    },
    orders: ((orders.data ?? []) as unknown[]).map(toTrackedOrder).filter((o): o is NonNullable<typeof o> => o !== null),
  };
}

/** Save name and phone, and the default address when one was given. Returns an error message on failure. */
export async function saveProfile(customer: CustomerRow, values: ProfileValues): Promise<string | null> {
  const db = getAdminClient();
  const updated = await db.from("customers").update({ full_name: values.name, phone: values.phone }).eq("id", customer.id);
  if (updated.error) return updated.error.message;
  if (!values.address) return null;

  const row = { recipient_name: values.name, phone: values.phone, division: values.address.division, district: values.address.district, area: values.address.area, address_line: values.address.address };
  const existing = await db.from("addresses").select("id").eq("customer_id", customer.id).eq("is_default", true).limit(1);
  const id = ((existing.data ?? []) as { id: string }[])[0]?.id;
  const saved = id ? await db.from("addresses").update(row).eq("id", id) : await db.from("addresses").insert({ ...row, customer_id: customer.id, is_default: true, label: "Home" });
  return saved.error ? saved.error.message : null;
}
