import { adminFail, adminRoute } from "@/lib/admin-auth";
import { PRODUCT_SELECT, toAdminProduct, validateProductPatch } from "@/lib/admin-products";
import { isUuid } from "@/lib/cart";
import { json, readJsonBody } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Show or hide a product, or feature it. Products you hide yourself are never shown again by the stock rule. */
export const PATCH = adminRoute<{ id: string }>(async (request, { db, params }) => {
  if (!isUuid(params.id)) return adminFail(404, "not_found", "That product was not found.");
  const body = await readJsonBody(request, 1_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const patch = validateProductPatch(body.value);
  if (!patch.ok) return adminFail(400, "invalid_request", patch.message);

  const { data, error } = await db.from("products").update(patch.update).eq("id", params.id).select(PRODUCT_SELECT).maybeSingle();
  if (error) throw new Error(`product update: ${error.message}`);
  const product = toAdminProduct(data);
  return product ? json({ ok: true, product }) : adminFail(404, "not_found", "That product was not found.");
});
