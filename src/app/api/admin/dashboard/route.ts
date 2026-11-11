import { getDashboard } from "@/lib/admin-queries";
import { isRangeKey } from "@/lib/admin-stats";
import { adminRoute } from "@/lib/admin-auth";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = adminRoute(async (request, { db }) => {
  const range = new URL(request.url).searchParams.get("range");
  return json({ ok: true, data: await getDashboard(db, isRangeKey(range) ? range : "7d") });
});
