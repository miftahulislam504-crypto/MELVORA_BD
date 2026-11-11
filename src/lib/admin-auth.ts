import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAuthUser, type AuthUser } from "./account";
import { json } from "./http";
import { getAdminClient } from "./supabase";

const fail = (status: number, code: string, message: string) => json({ ok: false, error: { code, message } }, status);

export type AdminCheck = { ok: true; user: AuthUser } | { ok: false; response: Response };

/**
 * Only someone who is signed in AND listed in admin_users gets through. The list can only be changed with SQL in Supabase,
 * so nobody can make themselves an admin by signing up with someone else's email address.
 */
export async function requireAdmin(request: Request): Promise<AdminCheck> {
  const user = await getAuthUser(request);
  if (!user) return { ok: false, response: fail(401, "unauthorized", "Please sign in.") };
  try {
    const { data, error } = await getAdminClient().from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
    if (error) {
      console.error("[admin] admin_users lookup failed:", error.message);
      return { ok: false, response: fail(503, "setup_needed", "The admin tables are not set up. Run supabase/migrations/0005_admin.sql in Supabase.") };
    }
    if (!data) return { ok: false, response: fail(403, "forbidden", "This account is not an admin.") };
    return { ok: true, user };
  } catch (error) {
    console.error("[admin] check failed:", error instanceof Error ? error.message : error);
    return { ok: false, response: fail(500, "server_error", "Something went wrong. Please try again in a moment.") };
  }
}

interface Context<P> {
  user: AuthUser;
  db: SupabaseClient;
  params: P;
}

/** Wraps an admin route: checks the admin, gives the handler a database client, and turns any crash into a plain 500. */
export function adminRoute<P = Record<string, never>>(handler: (request: Request, context: Context<P>) => Promise<Response>) {
  return async (request: Request, route: { params: Promise<P> }): Promise<Response> => {
    const check = await requireAdmin(request);
    if (!check.ok) return check.response;
    try {
      return await handler(request, { user: check.user, db: getAdminClient(), params: await route.params });
    } catch (error) {
      console.error("[admin] request failed:", error instanceof Error ? error.message : error);
      return fail(500, "server_error", "Something went wrong. Please try again in a moment.");
    }
  };
}

export const adminFail = fail;
