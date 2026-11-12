import raw from "../../../config/ai-providers.json";
import type { AiConfig, BreakerConfig, ProviderConfig, ProviderType } from "./types";

export const DEFAULT_BREAKER: BreakerConfig = {
  failureThreshold: 3,
  cooldownMs: 300_000,
  rateLimitCooldownMs: 120_000,
  authCooldownMs: 3_600_000,
  maxCooldownMs: 3_600_000,
};

const TYPES: ProviderType[] = ["gemini", "openai", "cloudflare"];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const int = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : fallback;

function parseProvider(value: unknown, index: number, warnings: string[]): ProviderConfig | null {
  if (!isObject(value)) {
    warnings.push(`providers[${index}] is not an object, skipped`);
    return null;
  }
  const id = typeof value.id === "string" ? value.id.trim() : "";
  if (!/^[a-z0-9_-]{1,30}$/.test(id)) {
    warnings.push(`providers[${index}] needs an id of lowercase letters, digits, - or _, skipped`);
    return null;
  }
  if (!TYPES.includes(value.type as ProviderType)) {
    warnings.push(`${id}: type must be one of ${TYPES.join(", ")}, skipped`);
    return null;
  }
  const model = typeof value.model === "string" ? value.model.trim() : "";
  if (!model) {
    warnings.push(`${id}: model is empty, skipped`);
    return null;
  }
  const keyEnv = Array.isArray(value.keyEnv) ? value.keyEnv.filter((k): k is string => typeof k === "string" && /^[A-Z0-9_]+$/.test(k)) : [];
  if (keyEnv.length === 0 || (value.type === "cloudflare" && keyEnv.length < 2)) {
    warnings.push(`${id}: keyEnv lists the environment variables holding the key${value.type === "cloudflare" ? " (account id, then token)" : ""}, skipped`);
    return null;
  }
  const baseUrl = typeof value.baseUrl === "string" && /^https?:\/\//.test(value.baseUrl) ? value.baseUrl.replace(/\/+$/, "") : undefined;
  if (value.type === "openai" && !baseUrl) {
    warnings.push(`${id}: an openai type provider needs a baseUrl, skipped`);
    return null;
  }
  const headers = isObject(value.headers)
    ? Object.fromEntries(Object.entries(value.headers).filter((e): e is [string, string] => typeof e[1] === "string"))
    : undefined;
  return {
    id,
    type: value.type as ProviderType,
    model,
    enabled: value.enabled !== false,
    keyEnv,
    baseUrl,
    timeoutMs: int(value.timeoutMs, 1000, 60_000, 12_000),
    retries: int(value.retries, 0, 3, 1),
    jsonMode: value.jsonMode === true,
    headers,
    extraBody: isObject(value.extraBody) ? value.extraBody : undefined,
    ...(value.vision === true ? { vision: true } : {}),
  };
}

/** Turn the config file into a safe config. A broken provider entry is skipped with a warning and never stops the others. */
export function parseAiConfig(input: unknown): { config: AiConfig; warnings: string[] } {
  const warnings: string[] = [];
  const v = isObject(input) ? input : {};
  const b = isObject(v.breaker) ? v.breaker : {};
  const providers: ProviderConfig[] = [];
  const seen = new Set<string>();
  (Array.isArray(v.providers) ? v.providers : []).forEach((entry, index) => {
    const provider = parseProvider(entry, index, warnings);
    if (!provider) return;
    if (seen.has(provider.id)) {
      warnings.push(`${provider.id}: listed twice, the second one is skipped`);
      return;
    }
    seen.add(provider.id);
    providers.push(provider);
  });
  const config: AiConfig = {
    providers,
    budgetMs: int(v.budgetMs, 2000, 120_000, 25_000),
    breaker: {
      failureThreshold: int(b.failureThreshold, 1, 20, DEFAULT_BREAKER.failureThreshold),
      cooldownMs: int(b.cooldownMs, 1000, 86_400_000, DEFAULT_BREAKER.cooldownMs),
      rateLimitCooldownMs: int(b.rateLimitCooldownMs, 1000, 86_400_000, DEFAULT_BREAKER.rateLimitCooldownMs),
      authCooldownMs: int(b.authCooldownMs, 1000, 86_400_000, DEFAULT_BREAKER.authCooldownMs),
      maxCooldownMs: int(b.maxCooldownMs, 1000, 86_400_000, DEFAULT_BREAKER.maxCooldownMs),
    },
  };
  if (providers.length === 0) warnings.push("no usable provider in config/ai-providers.json, only the template fallback will run");
  return { config, warnings };
}

/** The config shipped in config/ai-providers.json. */
export function defaultAiConfig(): AiConfig {
  const { config, warnings } = parseAiConfig(raw);
  for (const w of warnings) console.warn(`[ai] ${w}`);
  return config;
}

/** Providers that are switched on and have every environment variable they need. */
export function configuredProviders(config: AiConfig, env: Record<string, string | undefined>): ProviderConfig[] {
  return config.providers.filter((p) => p.enabled && p.keyEnv.every((name) => Boolean(env[name])));
}
