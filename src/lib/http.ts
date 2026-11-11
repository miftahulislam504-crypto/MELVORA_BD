/** Small helpers shared by the API routes. Plain web-standard Request/Response, so they also run in tests. */

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

/** 429 with a Retry-After header, in the same error shape the screens already show. */
export function tooManyRequests(retryAfterSeconds: number, message: string): Response {
  const wait = Math.max(1, Math.ceil(retryAfterSeconds));
  return new Response(JSON.stringify({ ok: false, error: { code: "rate_limited", message } }), {
    status: 429,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": String(wait) },
  });
}

export type BodyResult = { ok: true; value: unknown } | { ok: false; status: number };

/**
 * Read a JSON body of at most `maxBytes` BYTES. The body is read piece by piece and reading stops as soon as the limit is passed,
 * so a request that lies about (or leaves out) its Content-Length cannot make the server hold a huge body in memory.
 */
export async function readJsonBody(request: Request, maxBytes = 20_000): Promise<BodyResult> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, status: 413 };

  let text: string;
  try {
    if (!request.body) {
      text = "";
    } else {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return { ok: false, status: 413 };
        }
        chunks.push(value);
      }
      const all = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        all.set(chunk, offset);
        offset += chunk.byteLength;
      }
      text = new TextDecoder("utf-8", { fatal: true }).decode(all);
    }
  } catch {
    return { ok: false, status: 400 };
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, status: 400 };
  }
}

export const bearerToken = (request: Request): string | null => {
  const match = /^Bearer\s+([\w.~+/=-]+)$/i.exec(request.headers.get("authorization") ?? "");
  return match && match[1].length <= 4096 ? match[1] : null;
};
