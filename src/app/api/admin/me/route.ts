import { adminRoute } from "@/lib/admin-auth";
import { bearerToken, json } from "@/lib/http";
import { aalFromToken, mfaRequired, mfaState } from "@/lib/mfa";

export const dynamic = "force-dynamic";

/**
 * Used by the admin screens to find out whether the signed-in person is an admin, and whether the authenticator code
 * still has to be set up ("enroll") or entered ("verify"). This is the one admin route that accepts a password-only sign-in.
 */
export const GET = adminRoute(
  async (request, { user, db }) => {
    const required = mfaRequired();
    const aal = aalFromToken(bearerToken(request));
    let hasVerifiedFactor = false;
    if (required && aal !== "aal2") {
      const { data, error } = await db.auth.admin.mfa.listFactors({ userId: user.id });
      if (error) throw new Error(`mfa factors: ${error.message}`);
      hasVerifiedFactor = (data?.factors ?? []).some((f) => f.factor_type === "totp" && f.status === "verified");
    }
    return json({ ok: true, email: user.email, mfa: { required, state: mfaState({ required, aal, hasVerifiedFactor }) } });
  },
  { allowAal1: true },
);
