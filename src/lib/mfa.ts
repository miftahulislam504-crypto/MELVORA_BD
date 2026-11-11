/**
 * Two-step sign-in for the admin (an authenticator-app code on top of the password).
 *
 * Supabase marks every sign-in token with an "assurance level": aal1 is a password only, aal2 is a password plus a
 * verified code. The server has already checked the token with Supabase before this file reads it, so the claim can be trusted.
 */

export type Aal = "aal1" | "aal2";

function decodeBase64Url(part: string): string {
  const base64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** The assurance level inside a sign-in token, or null when the token has none or cannot be read (treated as not verified). */
export function aalFromToken(token: string | null | undefined): Aal | null {
  const part = token?.split(".")[1];
  if (!part) return null;
  try {
    const claims = JSON.parse(decodeBase64Url(part)) as { aal?: unknown };
    return claims.aal === "aal2" ? "aal2" : claims.aal === "aal1" ? "aal1" : null;
  } catch {
    return null;
  }
}

/**
 * Is the code required to use the admin? Yes unless ADMIN_MFA_REQUIRED is set to false.
 * The switch is only an emergency exit for a lost phone while the account's factor is being reset in Supabase.
 */
export function mfaRequired(setting: string | undefined = process.env.ADMIN_MFA_REQUIRED): boolean {
  return !["false", "0", "off", "no"].includes((setting ?? "").trim().toLowerCase());
}

export type MfaState = "ok" | "verify" | "enroll";

/** What the admin screen has to do next. */
export function mfaState(input: { required: boolean; aal: Aal | null; hasVerifiedFactor: boolean }): MfaState {
  if (!input.required || input.aal === "aal2") return "ok";
  return input.hasVerifiedFactor ? "verify" : "enroll";
}
