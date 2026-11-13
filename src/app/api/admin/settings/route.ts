import { adminFail, adminRoute } from "@/lib/admin-auth";
import { applyStockRule, getSettings, saveSettings } from "@/lib/admin-queries";
import { json, readJsonBody } from "@/lib/http";
import { validateOpsSettings } from "@/lib/ops-settings";

export const dynamic = "force-dynamic";

export const GET = adminRoute(async (_request, { db }) => json({ ok: true, settings: await getSettings(db) }));

/** Save the settings, then apply the stock rule right away so a change of the hide delay takes effect at once. */
export const PUT = adminRoute(async (request, { db }) => {
  const body = await readJsonBody(request, 2_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const settings = validateOpsSettings(body.value);
  if (!settings.ok) return json({ ok: false, error: { code: "invalid_settings", message: "Please correct the highlighted fields." }, fieldErrors: settings.errors }, 422);
  await saveSettings(db, settings.value);
  return json({ ok: true, settings: settings.value, applied: await applyStockRule(db) });
});
