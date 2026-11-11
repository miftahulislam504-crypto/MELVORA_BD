import "server-only";
import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "./env";

/** Read-only client for public catalog data. Safe: RLS and public views limit what it can see. */
export function getPublicClient() {
  return createClient(serverEnv("NEXT_PUBLIC_SUPABASE_URL"), serverEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false },
  });
}

/** Full-access client for sync, orders and automation. Server only, never import in client code. */
export function getAdminClient() {
  return createClient(serverEnv("NEXT_PUBLIC_SUPABASE_URL"), serverEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
