import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import raw from "../../config/social.json";
import { parseSocialConfig, parseSocialSettings, toStoredSocial, type SocialSettings } from "./social/config";
import { summarizeSocial, type PostRowForView, type SocialOverview } from "./social/summary";
import { dhakaDayStart } from "./social/time";
import { PLATFORMS, type Env } from "./social/types";

type Db = SupabaseClient;

const isMissingTable = (error: { code?: string; message?: string }) => error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? "");

export type SocialOverviewResult = { ok: true; data: SocialOverview } | { ok: false; setupNeeded: true };

type Joined = Omit<PostRowForView, "product_name" | "product_code"> & { products: { name: string; product_code: string | null } | { name: string; product_code: string | null }[] | null };

/** Settings, platform readiness (names of missing secrets only) and the latest 40 posts. Never contains a secret. */
export async function getSocialOverview(db: Db, env: Env = process.env as Env, now = Date.now()): Promise<SocialOverviewResult> {
  const { config, warnings } = parseSocialConfig(raw);
  const [settingsResult, recentResult, todayResult] = await Promise.all([
    db.from("app_settings").select("value").eq("key", "social").maybeSingle(),
    db
      .from("social_posts")
      .select("id, platform, status, caption, image_url, external_url, error, error_kind, attempts, retryable, created_at, posted_at, next_attempt_at, products(name, product_code)")
      .order("created_at", { ascending: false })
      .limit(40),
    db.from("social_posts").select("platform").neq("status", "skipped").gte("created_at", new Date(dhakaDayStart(now)).toISOString()),
  ]);
  for (const result of [settingsResult, recentResult, todayResult]) {
    if (result.error) {
      if (isMissingTable(result.error)) return { ok: false, setupNeeded: true };
      throw new Error(`social overview: ${result.error.message}`);
    }
  }
  const settings = parseSocialSettings(settingsResult.data?.value);
  const recent: PostRowForView[] = ((recentResult.data ?? []) as unknown as Joined[]).map((r) => {
    const p = Array.isArray(r.products) ? r.products[0] : r.products;
    const { products: _products, ...rest } = r;
    void _products;
    return { ...rest, product_name: p?.name ?? null, product_code: p?.product_code ?? null };
  });
  const perPlatform = new Map<string, number>();
  for (const row of (todayResult.data ?? []) as { platform: string }[]) perPlatform.set(row.platform, (perPlatform.get(row.platform) ?? 0) + 1);
  const todayCount = Math.max(0, ...PLATFORMS.filter((p) => settings.platforms[p]).map((p) => perPlatform.get(p) ?? 0));
  return { ok: true, data: summarizeSocial({ settings, config, env, recent, todayCount, warnings }) };
}

export async function saveSocialSettings(db: Db, settings: SocialSettings): Promise<void> {
  const { error } = await db.from("app_settings").upsert({ key: "social", value: toStoredSocial(settings), updated_at: new Date().toISOString() });
  if (error) {
    if (isMissingTable(error)) throw new Error("setup_needed");
    throw new Error(`saving social settings: ${error.message}`);
  }
}

/** Let the next run try a failed post again from the start. Returns false when there is no such failed post. */
export async function retryPost(db: Db, id: number): Promise<boolean> {
  const { data, error } = await db.from("social_posts").update({ attempts: 0, retryable: true, next_attempt_at: null, alerted: false }).eq("id", id).eq("status", "failed").select("id");
  if (error) throw new Error(`retry: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Give up on a failed or waiting post for good. Returns false when there is no such post. */
export async function skipPost(db: Db, id: number): Promise<boolean> {
  const { data, error } = await db.from("social_posts").update({ status: "skipped", alerted: true, error: "Skipped by you." }).eq("id", id).in("status", ["failed", "queued"]).select("id");
  if (error) throw new Error(`skip: ${error.message}`);
  return (data ?? []).length > 0;
}
