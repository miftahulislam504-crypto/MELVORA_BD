/** Bangladesh has no daylight saving: always UTC+6. "Today" for the per-day limit means the Dhaka day. */
const DHAKA_OFFSET_MS = 6 * 3_600_000;

/** "2026-11-09" for the Dhaka day that contains this moment. */
export const dhakaDate = (ms: number): string => new Date(ms + DHAKA_OFFSET_MS).toISOString().slice(0, 10);

/** The moment (milliseconds) the Dhaka day began. */
export const dhakaDayStart = (ms: number): number => Date.parse(`${dhakaDate(ms)}T00:00:00Z`) - DHAKA_OFFSET_MS;

/** "2026-11" for the Dhaka month (folder name for the pictures). */
export const dhakaMonth = (ms: number): string => dhakaDate(ms).slice(0, 7);
