import { adminRoute } from "@/lib/admin-auth";
import { applyStockRule } from "@/lib/admin-queries";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Run the out-of-stock rule now (it also runs every few hours from the scheduled job). */
export const POST = adminRoute(async (_request, { db }) => json({ ok: true, applied: await applyStockRule(db) }));
