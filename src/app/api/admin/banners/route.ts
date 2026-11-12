import { adminFail, adminRoute } from "@/lib/admin-auth";
import { json, readJsonBody } from "@/lib/http";
import { toBanner, validateBanner } from "@/lib/home-content";

export const dynamic = "force-dynamic";

const MAX_BANNERS = 12;
const COLUMNS = "id, badge, title, highlight, subtitle, image_url, cta_label, cta_href, cta2_label, cta2_href, sort_order, is_active, starts_at, ends_at";

/** Add a slider banner. */
export const POST = adminRoute(async (request, { db }) => {
  const body = await readJsonBody(request, 4_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const result = validateBanner(body.value);
  if (!result.ok) return json({ ok: false, error: { code: "invalid_banner", message: "Please correct the highlighted fields." }, fieldErrors: result.errors }, 422);

  const { count, error: countError } = await db.from("home_banners").select("id", { count: "exact", head: true });
  if (countError) {
    if (countError.code === "42P01" || countError.code === "PGRST205") return adminFail(409, "setup_needed", "Run supabase/migrations/0011_homepage.sql in Supabase to manage the homepage.");
    throw new Error(`banner count: ${countError.message}`);
  }
  if ((count ?? 0) >= MAX_BANNERS) return adminFail(409, "too_many", `You can have at most ${MAX_BANNERS} slides. Delete one first.`);

  const { data, error } = await db.from("home_banners").insert(result.row).select(COLUMNS).single();
  if (error) throw new Error(`banner insert: ${error.message}`);
  return json({ ok: true, banner: toBanner(data) }, 201);
});
