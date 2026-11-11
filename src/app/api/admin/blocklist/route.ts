import { adminFail, adminRoute } from "@/lib/admin-auth";
import { BLOCK_SELECT, parseBlockInput, toBlockedContact } from "@/lib/blocklist";
import { json, readJsonBody } from "@/lib/http";

export const dynamic = "force-dynamic";

/** The blocklist, switched-on entries first, then the most recent. */
export const GET = adminRoute(async (_request, { db }) => {
  const { data, error } = await db.from("blocked_contacts").select(BLOCK_SELECT).order("active", { ascending: false }).order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(`blocklist read: ${error.message}`);
  return json({ ok: true, items: ((data ?? []) as unknown[]).map(toBlockedContact).filter((i): i is NonNullable<typeof i> => i !== null) });
});

/** Add something to the blocklist. Adding what is already there switches it back on and keeps its hit count. */
export const POST = adminRoute(async (request, { db, user }) => {
  const body = await readJsonBody(request, 2_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const parsed = parseBlockInput(body.value);
  if (!parsed.ok) return adminFail(400, "invalid_request", parsed.message);

  const { data, error } = await db
    .from("blocked_contacts")
    .upsert({ kind: parsed.kind, value: parsed.value, match_value: parsed.matchValue, reason: parsed.reason, active: true, created_by: user.id }, { onConflict: "kind,match_value" })
    .select(BLOCK_SELECT)
    .single();
  if (error) throw new Error(`blocklist add: ${error.message}`);
  const item = toBlockedContact(data);
  if (!item) throw new Error("blocklist add: unreadable row");
  return json({ ok: true, item });
});
