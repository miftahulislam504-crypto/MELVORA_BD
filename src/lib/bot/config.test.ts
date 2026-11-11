import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_BOT_SETTINGS, parseBotSettings, toStoredBot, validateBotSettings } from "./config";

test("the bot starts switched off with modest limits", () => {
  assert.equal(DEFAULT_BOT_SETTINGS.enabled, false);
  assert.deepEqual(parseBotSettings(undefined), DEFAULT_BOT_SETTINGS);
  assert.deepEqual(parseBotSettings("junk"), DEFAULT_BOT_SETTINGS);
  assert.deepEqual(parseBotSettings(null), DEFAULT_BOT_SETTINGS);
});

test("each stored field is read alone and a broken one falls back alone", () => {
  const s = parseBotSettings({ enabled: true, comments: false, comments_per_hour: 5, comments_per_day: "many", messages_per_hour: 0 });
  assert.deepEqual(s, { enabled: true, comments: false, messenger: true, commentsPerHour: 5, commentsPerDay: 100, messagesPerHour: 12 });
});

test("what the screen saves is what is read back", () => {
  const settings = { enabled: true, comments: true, messenger: false, commentsPerHour: 10, commentsPerDay: 50, messagesPerHour: 6 };
  assert.deepEqual(parseBotSettings(toStoredBot(settings)), settings);
});

test("the form is checked field by field", () => {
  const good = { enabled: true, comments: true, messenger: true, commentsPerHour: 20, commentsPerDay: 100, messagesPerHour: 12 };
  assert.deepEqual(validateBotSettings(good), { ok: true, value: good });
  const bad = validateBotSettings({ enabled: "yes", comments: true, messenger: null, commentsPerHour: 0, commentsPerDay: 5000, messagesPerHour: 1.5 });
  assert.ok(!bad.ok);
  assert.deepEqual(Object.keys(bad.errors).sort(), ["commentsPerDay", "commentsPerHour", "enabled", "messagesPerHour", "messenger"]);
  const order = validateBotSettings({ ...good, commentsPerHour: 60, commentsPerDay: 50 });
  assert.ok(!order.ok && order.errors.commentsPerHour?.includes("daily"));
  assert.ok(!validateBotSettings(undefined).ok);
  assert.ok(!validateBotSettings({ ...good, commentsPerHour: Number.NaN }).ok, "NaN from an empty field");
});
