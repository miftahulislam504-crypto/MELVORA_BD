/** Where to go after signing in. Only a few pages on this site are allowed, so a link cannot send people somewhere else. */
export function safeNextPath(value: unknown, fallback = "/account"): string {
  if (typeof value !== "string") return fallback;
  const ok = /^\/(account|checkout|cart)(\/[a-z0-9-]*)?$/.test(value) || /^\/admin(\/[A-Za-z0-9-]+){0,2}$/.test(value);
  return ok ? value : fallback;
}
