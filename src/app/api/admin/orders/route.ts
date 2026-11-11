import { adminRoute } from "@/lib/admin-auth";
import { listOrders } from "@/lib/admin-queries";
import { parseOrderListQuery } from "@/lib/admin-orders";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = adminRoute(async (request, { db }) => json({ ok: true, ...(await listOrders(db, parseOrderListQuery(new URL(request.url).searchParams))) }));
