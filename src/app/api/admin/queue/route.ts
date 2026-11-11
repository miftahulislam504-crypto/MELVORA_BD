import { adminRoute } from "@/lib/admin-auth";
import { getQueue } from "@/lib/admin-queries";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = adminRoute(async (_request, { db }) => json({ ok: true, orders: await getQueue(db) }));
