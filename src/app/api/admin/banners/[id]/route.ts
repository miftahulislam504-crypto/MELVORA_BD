import { adminFail, adminRoute } from "@/lib/admin-auth";
import { json, readJsonBody } from "@/lib/http";
import { toBanner, validateBanner } from "@/lib/home-content";

export const dynamic = "force-dynamic";

const COLUMNS = "id, badge, title, highlight, subtitle, image_url, cta_label, cta_href, cta2_label, cta2_href, sort_order, is_active, starts_at, ends_at";
const parseId = (raw: string): number | null => (/^\d{1,9}$/.test(raw) && Number(raw) > 0 ? Number(raw) : null);

/** Change a slider banner (all its fields at once). */
export const PUT = adminRoute<{ id: string }>(async (request, { db, params }) => {
  const id = parseId(params.id);
  if (id === null) return adminFail(404, "not_found", "That slide was not found.");
  const body = await readJsonBody(request, 4_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const result = validateBanner(body.value);
  if (!result.ok) return json({ ok: false, error: { code: "invalid_banner", message: "Please correct the highlighted fields." }, fieldErrors: result.errors }, 422);
  const { data, error } = await db.from("home_banners").update(result.row).eq("id", id).select(COLUMNS).maybeSingle();
  if (error) throw new Error(`banner update: ${error.message}`);
  const banner = toBanner(data);
  return banner ? json({ ok: true, banner }) : adminFail(404, "not_found", "That slide was not found.");
});

/** Delete a slider banner. */
export const DELETE = adminRoute<{ id: string }>(async (_request, { db, params }) => {
  const id = parseId(params.id);
  if (id === null) return adminFail(404, "not_found", "That slide was not found.");
  const { error } = await db.from("home_banners").delete().eq("id", id);
  if (error) throw new Error(`banner delete: ${error.message}`);
  return json({ ok: true });
});
