/**
 * Products missing from the supplier feed are marked discontinued only when the feed was read completely
 * in a full run AND it still contains most of what we already know. This stops a half-broken API
 * response from wiping the catalog.
 */
export function shouldDiscontinueMissing(opts: {
  mode: "full" | "quick";
  complete: boolean;
  seenCount: number;
  knownActiveCount: number;
}): boolean {
  if (opts.mode !== "full" || !opts.complete) return false;
  if (opts.knownActiveCount === 0) return true;
  return opts.seenCount >= Math.ceil(opts.knownActiveCount * 0.7);
}
