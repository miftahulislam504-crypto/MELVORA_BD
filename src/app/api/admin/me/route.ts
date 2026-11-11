import { adminRoute } from "@/lib/admin-auth";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Used by the admin screens to find out whether the signed-in person is an admin. */
export const GET = adminRoute(async (_request, { user }) => json({ ok: true, email: user.email }));
