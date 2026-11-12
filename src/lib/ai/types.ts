/** Shared types for the AI fallback router (Phase 5). Pure types: safe to import from the app and from automation scripts. */

export type ProviderType = "gemini" | "openai" | "cloudflare";

export interface ProviderConfig {
  /** Short name shown in logs and the admin screen (also the key of the circuit breaker). */
  id: string;
  /** gemini = Google's generateContent API; openai = any OpenAI-style /chat/completions (Groq, OpenRouter); cloudflare = Workers AI REST. */
  type: ProviderType;
  model: string;
  enabled: boolean;
  /** Environment variables that must all be set for the provider to be used (gemini/openai: the API key; cloudflare: account id, then token). */
  keyEnv: string[];
  baseUrl?: string;
  timeoutMs: number;
  /** Extra tries on the same provider after a timeout or server error (a rate limit never retries, it moves on). */
  retries: number;
  /** Ask the provider for JSON output when the task wants JSON. Turn off for models that reject the option. */
  jsonMode: boolean;
  headers?: Record<string, string>;
  /** Merged into the request body (advanced, for provider specific options). */
  extraBody?: Record<string, unknown>;
  /** The model can look at pictures. Only providers with this switched on get the images a task attaches; the others get the text alone. */
  vision?: boolean;
}

/** A picture sent along with the text (Phase 10: product photos). `data` is base64 without the "data:" prefix. */
export interface ImagePart {
  mimeType: string;
  data: string;
}

export interface BreakerConfig {
  /** Consecutive timeouts/server errors before the provider is paused. */
  failureThreshold: number;
  cooldownMs: number;
  rateLimitCooldownMs: number;
  /** Pause after a rejected key, a missing model or an empty balance (nothing fixes itself in minutes). */
  authCooldownMs: number;
  maxCooldownMs: number;
}

export interface AiConfig {
  providers: ProviderConfig[];
  /** Total time one call may spend on providers before falling back to the template. */
  budgetMs: number;
  breaker: BreakerConfig;
}

export type ErrorKind =
  | "rate_limit"
  | "timeout"
  | "network"
  | "server"
  | "auth"
  | "config"
  | "quota"
  | "bad_response"
  | "blocked"
  | "invalid_output";

export class AiProviderError extends Error {
  constructor(
    message: string,
    public kind: ErrorKind,
    public status?: number,
    public retryAfterMs?: number,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}

export interface ProviderRequest {
  system: string;
  user: string;
  json: boolean;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  images?: ImagePart[];
}

export type Env = Record<string, string | undefined>;
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
