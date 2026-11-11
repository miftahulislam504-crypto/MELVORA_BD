/**
 * Bot settings kept in the database (app_settings row "bot", edited in Admin > Inbox), so they change without a deploy.
 * Stored with snake_case keys; the screen and the code use camelCase. A missing or broken value falls back to the safe default.
 */

export interface BotSettings {
  /** Master switch. Off: Meta's messages are still stored, but nothing is answered. */
  enabled: boolean;
  /** Answer comments on our posts. */
  comments: boolean;
  /** Answer Messenger messages. */
  messenger: boolean;
  /** Public comment replies per hour and per day, together for the whole page. */
  commentsPerHour: number;
  commentsPerDay: number;
  /** Bot messages to one person per hour. */
  messagesPerHour: number;
}

export const DEFAULT_BOT_SETTINGS: BotSettings = { enabled: false, comments: true, messenger: true, commentsPerHour: 20, commentsPerDay: 100, messagesPerHour: 12 };

export type BotSettingsErrors = Partial<Record<keyof BotSettings, string>>;

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const int = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

const LIMITS = {
  commentsPerHour: { min: 1, max: 200, stored: "comments_per_hour" },
  commentsPerDay: { min: 1, max: 1000, stored: "comments_per_day" },
  messagesPerHour: { min: 1, max: 60, stored: "messages_per_hour" },
} as const;

/** What is in the database to complete settings. Every field falls back by itself. */
export function parseBotSettings(stored: unknown): BotSettings {
  const v = obj(stored);
  const d = DEFAULT_BOT_SETTINGS;
  return {
    enabled: typeof v.enabled === "boolean" ? v.enabled : d.enabled,
    comments: typeof v.comments === "boolean" ? v.comments : d.comments,
    messenger: typeof v.messenger === "boolean" ? v.messenger : d.messenger,
    commentsPerHour: int(v.comments_per_hour, LIMITS.commentsPerHour.min, LIMITS.commentsPerHour.max) ?? d.commentsPerHour,
    commentsPerDay: int(v.comments_per_day, LIMITS.commentsPerDay.min, LIMITS.commentsPerDay.max) ?? d.commentsPerDay,
    messagesPerHour: int(v.messages_per_hour, LIMITS.messagesPerHour.min, LIMITS.messagesPerHour.max) ?? d.messagesPerHour,
  };
}

export function toStoredBot(s: BotSettings): Record<string, unknown> {
  return { enabled: s.enabled, comments: s.comments, messenger: s.messenger, comments_per_hour: s.commentsPerHour, comments_per_day: s.commentsPerDay, messages_per_hour: s.messagesPerHour };
}

/** The admin screen's form, checked. Unlike parse, a wrong value is an error to show, not something to silently fix. */
export function validateBotSettings(input: unknown): { ok: true; value: BotSettings } | { ok: false; errors: BotSettingsErrors } {
  const v = obj(input);
  const errors: BotSettingsErrors = {};
  for (const key of ["enabled", "comments", "messenger"] as const) if (typeof v[key] !== "boolean") errors[key] = "Choose on or off.";
  const numbers = {} as Record<"commentsPerHour" | "commentsPerDay" | "messagesPerHour", number>;
  for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const { min, max } = LIMITS[key];
    const value = int(v[key], min, max);
    if (value === null) errors[key] = `Enter a whole number from ${min} to ${max}.`;
    else numbers[key] = value;
  }
  if (!errors.commentsPerHour && !errors.commentsPerDay && numbers.commentsPerHour > numbers.commentsPerDay) errors.commentsPerHour = "The hourly limit cannot be higher than the daily limit.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { enabled: v.enabled as boolean, comments: v.comments as boolean, messenger: v.messenger as boolean, ...numbers } };
}
