import { AiProviderError, type Env, type ErrorKind, type FetchLike, type ProviderConfig, type ProviderRequest } from "./types";
import { cleanModelText } from "./validate";

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const CLOUDFLARE_BASE = "https://api.cloudflare.com/client/v4";

/** "Retry-After" as milliseconds: seconds, or an HTTP date. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
}

/** Gemini sometimes puts the wait in the error body ("retryDelay": "34s") instead of a header. */
function retryDelayFromBody(body: string): number | undefined {
  const m = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.round(Number(m[1]) * 1000) : undefined;
}

export function classifyStatus(status: number): ErrorKind {
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "auth";
  if (status === 402) return "quota";
  if (status === 404) return "config";
  if (status === 408) return "timeout";
  if (status >= 500) return "server";
  return "bad_response";
}

interface Prepared {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function prepare(p: ProviderConfig, req: ProviderRequest, env: Env): Prepared {
  const key = env[p.keyEnv[0]] ?? "";
  // Pictures go only to providers marked `vision`; everyone else answers from the text alone.
  const images = p.vision && req.images && req.images.length > 0 ? req.images : [];
  if (p.type === "gemini") {
    const generationConfig: Record<string, unknown> = { temperature: req.temperature, maxOutputTokens: req.maxTokens };
    if (req.json && p.jsonMode) generationConfig.responseMimeType = "application/json";
    return {
      url: `${p.baseUrl ?? GEMINI_BASE}/models/${p.model}:generateContent`,
      headers: { "x-goog-api-key": key },
      body: {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: "user", parts: [{ text: req.user }, ...images.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.data } }))] }],
        generationConfig,
        ...p.extraBody,
      },
    };
  }
  const messages = [
    { role: "system", content: req.system },
    {
      role: "user",
      content:
        p.type === "openai" && images.length > 0
          ? [{ type: "text", text: req.user }, ...images.map((img) => ({ type: "image_url", image_url: { url: `data:${img.mimeType};base64,${img.data}` } }))]
          : req.user,
    },
  ];
  if (p.type === "openai") {
    return {
      url: `${p.baseUrl}/chat/completions`,
      headers: { Authorization: `Bearer ${key}` },
      body: {
        model: p.model,
        messages,
        temperature: req.temperature,
        max_tokens: req.maxTokens,
        ...(req.json && p.jsonMode ? { response_format: { type: "json_object" } } : {}),
        ...p.extraBody,
      },
    };
  }
  // cloudflare: keyEnv = [account id variable, token variable]
  const account = env[p.keyEnv[0]] ?? "";
  const token = env[p.keyEnv[1]] ?? "";
  return {
    url: `${p.baseUrl ?? CLOUDFLARE_BASE}/accounts/${encodeURIComponent(account)}/ai/run/${p.model}`,
    headers: { Authorization: `Bearer ${token}` },
    body: {
      messages,
      temperature: req.temperature,
      max_tokens: req.maxTokens,
      ...(req.json && p.jsonMode ? { response_format: { type: "json_object" } } : {}),
      ...p.extraBody,
    },
  };
}

const asRecord = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

function textOfParts(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => (typeof part === "string" ? part : String(asRecord(part).text ?? ""))).join("");
  return "";
}

/** Pull the answer text out of each provider's response shape. Throws AiProviderError for blocked, cut-off or empty answers. */
export function extractText(type: ProviderConfig["type"], data: unknown): string {
  const d = asRecord(data);
  let text = "";
  if (type === "gemini") {
    const candidate = asRecord(Array.isArray(d.candidates) ? d.candidates[0] : undefined);
    if (Object.keys(candidate).length === 0) {
      const block = asRecord(d.promptFeedback).blockReason;
      throw new AiProviderError(block ? `prompt blocked (${String(block)})` : "no answer in the response", block ? "blocked" : "bad_response");
    }
    const finish = String(candidate.finishReason ?? "");
    if (["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"].includes(finish)) throw new AiProviderError(`answer blocked (${finish})`, "blocked");
    const parts = asRecord(candidate.content).parts;
    text = Array.isArray(parts) ? parts.filter((part) => !asRecord(part).thought).map((part) => String(asRecord(part).text ?? "")).join("") : "";
    if (finish === "MAX_TOKENS") throw new AiProviderError("answer was cut off (token limit)", "bad_response");
  } else {
    const result = type === "cloudflare" ? asRecord(d.result) : d;
    if (type === "cloudflare" && d.success === false) {
      const first = asRecord(Array.isArray(d.errors) ? d.errors[0] : undefined);
      throw new AiProviderError(`Workers AI error: ${String(first.message ?? "unknown")}`.slice(0, 200), "bad_response");
    }
    const choice = asRecord(Array.isArray(result.choices) ? result.choices[0] : undefined);
    if (Object.keys(choice).length > 0) {
      const finish = String(choice.finish_reason ?? "");
      if (finish === "content_filter") throw new AiProviderError("answer blocked (content filter)", "blocked");
      text = textOfParts(asRecord(choice.message).content);
      if (finish === "length") throw new AiProviderError("answer was cut off (token limit)", "bad_response");
    } else if (type === "cloudflare") {
      const response = result.response;
      text = typeof response === "string" ? response : response && typeof response === "object" ? JSON.stringify(response) : "";
    }
  }
  const clean = cleanModelText(text);
  if (!clean) throw new AiProviderError("empty answer", "bad_response");
  return clean;
}

/** One request to one provider. Returns the answer text or throws an AiProviderError that says what kind of failure it was. */
export async function callProvider(p: ProviderConfig, req: ProviderRequest, env: Env, fetchImpl: FetchLike): Promise<string> {
  const { url, headers, body } = prepare(p, req, env);
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...p.headers, ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(req.timeoutMs),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") throw new AiProviderError(`no answer within ${Math.round(req.timeoutMs / 1000)}s`, "timeout");
    throw new AiProviderError(`network error: ${error instanceof Error ? error.message : "unknown"}`.slice(0, 200), "network");
  }

  let raw: string;
  try {
    raw = await response.text();
  } catch {
    throw new AiProviderError("the response was cut off", "network", response.status);
  }

  if (!response.ok) {
    const kind = classifyStatus(response.status);
    const retryAfter = parseRetryAfter(response.headers.get("retry-after")) ?? retryDelayFromBody(raw);
    throw new AiProviderError(`HTTP ${response.status}: ${raw.replace(/\s+/g, " ").slice(0, 160)}`, kind, response.status, retryAfter);
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AiProviderError("the response was not JSON", "bad_response", response.status);
  }
  return extractText(p.type, data);
}
