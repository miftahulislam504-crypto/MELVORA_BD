import { adminFail, adminRoute } from "@/lib/admin-auth";
import { BLOCK_SELECT, parseBlockId, toBlockedContact } from "@/lib/blocklist";
import { json, readJsonBody } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Switch an entry on or off. Off keeps it on the list (and its hit count) but orders go through again. */
export const PATCH = adminRoute<{ id: string }>(async (request, { db, params }) => {
  const id = parseBlockId(params.id);
  if (id === null) return adminFail(404, "not_found", "That entry was not found.");
  const body = await readJsonBody(request, 500);
  const active = body.ok && typeof body.value === "object" && body.value !== null ? (body.value as { active?: unknown }).active : undefined;
  if (typeof active !== "boolean") return adminFail(400, "invalid_request", "Send active as true or false.");

  const { data, error } = await db.from("blocked_contacts").update({ active }).eq("id", id).select(BLOCK_SELECT).maybeSingle();
  if (error) throw new Error(`blocklist update: ${error.message}`);
  const item = toBlockedContact(data);
  return item ? json({ ok: true, item }) : adminFail(404, "not_found", "That entry was not found.");
});

/** Remove an entry for good. */
export const DELETE = adminRoute<{ id: string }>(async (_request, { db, params }) => {
  const id = parseBlockId(params.id);
  if (id === null) return adminFail(404, "not_found", "That entry was not found.");
  const { data, error } = await db.from("blocked_contacts").delete().eq("id", id).select("id");
  if (error) throw new Error(`blocklist delete: ${error.message}`);
  return (data ?? []).length > 0 ? json({ ok: true }) : adminFail(404, "not_found", "That entry was not found.");
});
