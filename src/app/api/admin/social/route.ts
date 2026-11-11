import { adminFail, adminRoute } from "@/lib/admin-auth";
import { getSocialOverview, retryPost, saveSocialSettings, skipPost } from "@/lib/admin-social";
import { json, readJsonBody } from "@/lib/http";
import { validateSocialSettings } from "@/lib/social/config";

export const dynamic = "force-dynamic";

const SETUP = "The social tables are not set up. Run supabase/migrations/0007_social.sql in Supabase.";

export const GET = adminRoute(async (_request, { db }) => {
  const result = await getSocialOverview(db);
  return result.ok ? json({ ok: true, data: result.data }) : adminFail(503, "setup_needed", SETUP);
});

/**
 * { "action": "save_settings", "settings": { enabled, perDay, cooldownDays, platforms: { telegram, facebook, instagram } } }
 * { "action": "retry", "id": 12 }   try a failed post again from the start (the next run does it)
 * { "action": "skip", "id": 12 }    give up on a failed or waiting post
 */
export const POST = adminRoute(async (request, { db }) => {
  const body = await readJsonBody(request, 3_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const v = body.value as { action?: unknown; id?: unknown; settings?: unknown };
  try {
    if (v.action === "save_settings") {
      const settings = validateSocialSettings(v.settings);
      if (!settings.ok) return json({ ok: false, error: { code: "invalid_settings", message: "Please correct the highlighted fields." }, fieldErrors: settings.errors }, 422);
      await saveSocialSettings(db, settings.value);
    } else if (v.action === "retry" || v.action === "skip") {
      if (typeof v.id !== "number" || !Number.isInteger(v.id) || v.id <= 0) return adminFail(400, "invalid_request", "Invalid request.");
      const done = v.action === "retry" ? await retryPost(db, v.id) : await skipPost(db, v.id);
      if (!done) return adminFail(404, "not_found", v.action === "retry" ? "That post is not a failed post." : "That post can no longer be skipped.");
    } else {
      return adminFail(400, "invalid_request", "Invalid request.");
    }
  } catch (error) {
    if (error instanceof Error && error.message === "setup_needed") return adminFail(503, "setup_needed", SETUP);
    throw error;
  }
  const result = await getSocialOverview(db);
  return result.ok ? json({ ok: true, data: result.data }) : adminFail(503, "setup_needed", SETUP);
});
