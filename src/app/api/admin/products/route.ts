import { adminRoute } from "@/lib/admin-auth";
import { parseProductListQuery } from "@/lib/admin-products";
import { listProducts } from "@/lib/admin-queries";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = adminRoute(async (request, { db }) => json({ ok: true, ...(await listProducts(db, parseProductListQuery(new URL(request.url).searchParams))) }));
