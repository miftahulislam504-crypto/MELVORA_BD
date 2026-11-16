import "server-only";

/** Read a required server-side environment variable or fail with a clear message. */
export function serverEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

const groups = {
  supabase: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"],
  supplier: ["SUPPLIER_API_BASE_URL", "SUPPLIER_API_KEY", "SUPPLIER_SECRET_KEY"],
  dropbazar: ["DROPBAZAR_API_KEY"],
  dropbazarWebhook: ["DROPBAZAR_WEBHOOK_SECRET"],
  gemini: ["GEMINI_API_KEY"],
  groq: ["GROQ_API_KEY"],
  openrouter: ["OPENROUTER_API_KEY"],
  cloudflareAi: ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AI_TOKEN"],
  telegram: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHANNEL_ID", "TELEGRAM_ADMIN_CHAT_ID"],
  meta: [
    "META_APP_SECRET",
    "META_PAGE_ID",
    "META_PAGE_ACCESS_TOKEN",
    "META_IG_USER_ID",
    "META_WEBHOOK_VERIFY_TOKEN",
  ],
} as const;

/** Which integrations have all their variables set. Returns booleans only, never values. */
export function integrationStatus(): Record<keyof typeof groups, boolean> {
  const result = {} as Record<keyof typeof groups, boolean>;
  for (const key of Object.keys(groups) as (keyof typeof groups)[]) {
    result[key] = groups[key].every((name) => Boolean(process.env[name]));
  }
  return result;
}
