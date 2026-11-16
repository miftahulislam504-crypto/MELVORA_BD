/**
 * The few DropbazarBD Partner API calls the shop makes at order time (https://www.dropbazarbd.com/api-docs):
 * districts, thanas, preview an order, place an order, cancel an order. Runs on the server only (the key must never reach a browser).
 * The catalog read is a different job and lives in automation/sync/dropbazar.ts.
 */

export interface DropbazarApiConfig {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export function dropbazarConfigFromEnv(): DropbazarApiConfig | null {
  const apiKey = process.env.DROPBAZAR_API_KEY;
  if (!apiKey) return null;
  return { apiKey, baseUrl: process.env.DROPBAZAR_API_BASE_URL || "https://www.dropbazarbd.com/api/v1" };
}

export class DropbazarError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "DropbazarError";
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The message DropbazarBD gave, with the first few field errors (Laravel style: errors: {field: [text]}). */
export function describeFailure(body: unknown, status: number): string {
  const b = isObject(body) ? body : {};
  const message = typeof b.message === "string" ? b.message.trim() : "";
  const errors: string[] = [];
  if (isObject(b.errors)) {
    for (const [field, value] of Object.entries(b.errors)) {
      const text = Array.isArray(value) ? value.filter((v) => typeof v === "string").join(" ") : typeof value === "string" ? value : "";
      if (text) errors.push(`${field}: ${text}`);
      if (errors.length === 3) break;
    }
  }
  const hint = status === 401 ? "The API key is wrong or was regenerated." : status === 403 ? "The key lacks the orders:write ability, or the DropbazarBD account is not approved." : status === 429 ? "Too many requests: wait a minute." : "";
  const detail = [message, ...errors].filter(Boolean).join(" · ");
  return [detail || `DropbazarBD answered HTTP ${status}.`, hint].filter(Boolean).join(" ").slice(0, 400);
}

export async function dropbazarCall(cfg: DropbazarApiConfig, method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
  const doFetch = cfg.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${cfg.baseUrl.replace(/\/+$/, "")}${path}`, {
      method,
      headers: { Authorization: `Bearer ${cfg.apiKey}`, Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(cfg.timeoutMs ?? 15_000),
    });
  } catch {
    throw new DropbazarError("Could not reach DropbazarBD (no answer in time). Nothing was changed on your side; try again.", 0);
  }
  let parsed: unknown = null;
  try {
    parsed = await res.json();
  } catch {
    // An empty or non-JSON answer is handled below by its status.
  }
  if (!res.ok) throw new DropbazarError(describeFailure(parsed, res.status), res.status);
  if (isObject(parsed) && parsed.success === false) throw new DropbazarError(describeFailure(parsed, 422), 422);
  return parsed;
}

/** The `data` part of an answer (every answer is {"success": true, "data": ...}). */
export const dataOf = (body: unknown): unknown => (isObject(body) && "data" in body ? body.data : body);
