import { adminFail, adminRoute } from "@/lib/admin-auth";
import { getAiOverview, resumeProviders } from "@/lib/admin-ai";
import { json, readJsonBody } from "@/lib/http";

export const dynamic = "force-dynamic";

const SETUP = "The AI tables are not set up. Run supabase/migrations/0006_ai.sql in Supabase.";

export const GET = adminRoute(async (_request, { db }) => {
  const result = await getAiOverview(db);
  return result.ok ? json({ ok: true, data: result.data }) : adminFail(503, "setup_needed", SETUP);
});

/** { "action": "resume" } un-pauses every provider; add "provider": "<id>" for one. */
export const POST = adminRoute(async (request, { db }) => {
  const body = await readJsonBody(request, 1_000);
  if (!body.ok) return adminFail(body.status, "invalid_request", "Invalid request.");
  const v = body.value as { action?: unknown; provider?: unknown };
  if (v.action !== "resume" || (v.provider !== undefined && (typeof v.provider !== "string" || !/^[a-z0-9_-]{1,30}$/.test(v.provider)))) return adminFail(400, "invalid_request", "Invalid request.");
  try {
    await resumeProviders(db, v.provider as string | undefined);
  } catch {
    return adminFail(503, "setup_needed", SETUP);
  }
  const result = await getAiOverview(db);
  return result.ok ? json({ ok: true, data: result.data }) : adminFail(503, "setup_needed", SETUP);
});
