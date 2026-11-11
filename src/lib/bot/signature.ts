/**
 * Checks that a webhook call really comes from Meta. Meta signs the raw request body with the app secret (HMAC SHA-256)
 * and sends it in the X-Hub-Signature-256 header as "sha256=<hex>". Uses Web Crypto, so it runs on Cloudflare Workers and in Node.
 */

const encoder = new TextEncoder();

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares two strings without stopping at the first difference. */
export function safeEqual(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  const length = Math.max(x.length, y.length);
  for (let i = 0; i < length; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export async function signBody(rawBody: string | Uint8Array, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const body = typeof rawBody === "string" ? encoder.encode(rawBody) : rawBody;
  return toHex(await crypto.subtle.sign("HMAC", key, body as BufferSource));
}

/** true only when the header is "sha256=<hex>" and matches the body signed with `secret`. A missing secret or header is always false. */
export async function verifyMetaSignature(rawBody: string | Uint8Array, header: string | null, secret: string | undefined): Promise<boolean> {
  if (!secret || !header) return false;
  const match = /^sha256=([0-9a-f]{64})$/i.exec(header.trim());
  if (!match) return false;
  try {
    return safeEqual(await signBody(rawBody, secret), match[1].toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Meta checks a new webhook address with a GET carrying hub.mode, hub.verify_token and hub.challenge.
 * Returns the challenge to echo back, or null when the request is not a valid check.
 */
export function webhookChallenge(params: URLSearchParams, verifyToken: string | undefined): string | null {
  if (!verifyToken) return null;
  if (params.get("hub.mode") !== "subscribe") return null;
  const given = params.get("hub.verify_token");
  const challenge = params.get("hub.challenge");
  if (given === null || challenge === null || challenge.length === 0 || challenge.length > 200) return null;
  return safeEqual(given, verifyToken) ? challenge : null;
}
