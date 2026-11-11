import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAuthUser, type AuthUser } from "./account";
import { bearerToken, json } from "./http";
import { aalFromToken, mfaRequired } from "./mfa";
import { getAdminClient } from "./supabase";

const fail = (status: number, code: string, message: string) => json({ ok: false, error: { code, message } }, status);

export type AdminCheck = { ok: true; user: AuthUser } | { ok: false; response: Response };

export interface AdminOptions {
  /** Only for /api/admin/me: let a password-only sign-in through, so the screen can ask for the authenticator code. */
  allowAal1?: boolean;
}

/**
 * Only someone who is signed in AND listed in admin_users gets through. The list can only be changed with SQL in Supabase,
 * so nobody can make themselves an admin by signing up with someone else's email address.
 */
export async function requireAdmin(request: Request, options: AdminOptions = {}): Promise<AdminCheck> {
  const user = await getAuthUser(request);
  if (!user) return { ok: false, response: fail(401, "unauthorized", "Please sign in.") };
  try {
    const { data, error } = await getAdminClient().from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
    if (error) {
      console.error("[admin] admin_users lookup failed:", error.message);
      return { ok: false, response: fail(503, "setup_needed", "The admin tables are not set up. Run supabase/migrations/0005_admin.sql in Supabase.") };
    }
    if (!data) return { ok: false, response: fail(403, "forbidden", "This account is not an admin.") };
    // Two-step sign-in: a password alone is not enough for anything except asking what to do next.
    if (!options.allowAal1 && mfaRequired() && aalFromToken(bearerToken(request)) !== "aal2") {
      return { ok: false, response: fail(403, "mfa_required", "Enter the code from your authenticator app to continue.") };
    }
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
export function adminRoute<P = Record<string, never>>(handler: (request: Request, context: Context<P>) => Promise<Response>, options: AdminOptions = {}) {
  return async (request: Request, route: { params: Promise<P> }): Promise<Response> => {
    const check = await requireAdmin(request, options);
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
