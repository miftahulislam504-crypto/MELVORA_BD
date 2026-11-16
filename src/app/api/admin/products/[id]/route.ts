import { adminFail, adminRoute } from "@/lib/admin-auth";
import { isMissingColumnError, PRODUCT_SELECT, PRODUCT_SELECT_BASIC, toAdminProduct, validateProductPatch } from "@/lib/admin-products";
import { isUuid } from "@/lib/cart";
import { refreshGroupHeads } from "@/lib/admin-queries";
import { json, readJsonBody } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Show or hide a product, feature it, mark it as a flash deal or best seller, or set its rating. Products you hide yourself are never shown again by the stock rule. */
export const PATCH = adminRoute<{ id: string }>(async (request, { db, params }) => {
  if (!isUuid(params.id)) return adminFail(404, "not_found", "That product was not found.");
  const body = await readJsonBody(request, 1_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const patch = validateProductPatch(body.value);
  if (!patch.ok) return adminFail(400, "invalid_request", patch.message);

  const touchesNewColumns = ["is_flash_deal", "is_best_seller", "rating_avg", "rating_count"].some((column) => column in patch.update);
  let { data, error } = await db.from("products").update(patch.update).eq("id", params.id).select(PRODUCT_SELECT).maybeSingle();
  if (error && isMissingColumnError(error)) {
    // Migration 0011 has not been run: the old fields still save, the new ones need it.
    if (touchesNewColumns) return adminFail(409, "setup_needed", "Run supabase/migrations/0011_homepage.sql in Supabase to use flash deals, best sellers and ratings.");
    ({ data, error } = await db.from("products").update(patch.update).eq("id", params.id).select(PRODUCT_SELECT_BASIC).maybeSingle());
  }
  if (error) throw new Error(`product update: ${error.message}`);
  // Hiding or showing a product can change which product of a look-alike group the shop lists.
  if ("is_visible" in patch.update) await refreshGroupHeads(db);
  const product = toAdminProduct(data);
  return product ? json({ ok: true, product }) : adminFail(404, "not_found", "That product was not found.");
});
