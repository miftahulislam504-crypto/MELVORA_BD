import { adminFail, adminRoute } from "@/lib/admin-auth";
import { json, readJsonBody } from "@/lib/http";
import { parseHomeContent, toBanner, validateHomeContent, type HomeBanner } from "@/lib/home-content";

export const dynamic = "force-dynamic";

const BANNER_COLUMNS = "id, badge, title, highlight, subtitle, image_url, cta_label, cta_href, cta2_label, cta2_href, sort_order, is_active, starts_at, ends_at";

/** Homepage text and every slider banner (also the switched-off ones), for Admin > Homepage. */
export const GET = adminRoute(async (_request, { db }) => {
  const [settings, banners] = await Promise.all([
    db.from("app_settings").select("value").eq("key", "home").maybeSingle(),
    db.from("home_banners").select(BANNER_COLUMNS).order("sort_order").order("id"),
  ]);
  // Table missing = migration 0011 has not been run.
  const missing = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205";
  if (missing(settings.error) || missing(banners.error)) return adminFail(409, "setup_needed", "Run supabase/migrations/0011_homepage.sql in Supabase to manage the homepage.");
  if (settings.error) throw new Error(`home settings: ${settings.error.message}`);
  if (banners.error) throw new Error(`home banners: ${banners.error.message}`);
  const list = ((banners.data ?? []) as unknown[]).map(toBanner).filter((b): b is HomeBanner => b !== null);
  return json({ ok: true, content: parseHomeContent((settings.data as { value: unknown } | null)?.value ?? {}), banners: list });
});

/** Save the homepage text. */
export const PUT = adminRoute(async (request, { db }) => {
  const body = await readJsonBody(request, 20_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const result = validateHomeContent(body.value);
  if (!result.ok) return json({ ok: false, error: { code: "invalid_content", message: "Please correct the highlighted fields." }, fieldErrors: result.errors }, 422);
  const { error } = await db.from("app_settings").upsert({ key: "home", value: result.value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return adminFail(409, "setup_needed", "Run supabase/migrations/0011_homepage.sql in Supabase to manage the homepage.");
    throw new Error(`home settings save: ${error.message}`);
  }
  return json({ ok: true, content: result.value });
});
