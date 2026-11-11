import assert from "node:assert/strict";
import { test } from "node:test";
import { formatBotReport } from "./report";

const none = { claimed: 0, done: 0, ignored: 0, failed: 0, uncertain: 0, retry: 0 };

test("a quiet run reads plainly and a run with unsure replies tells someone to check the Page", () => {
  assert.equal(formatBotReport(none, null), "Bot: 0 event(s) taken: 0 answered, 0 nothing to do, 0 to try again, 0 unsure, 0 failed.");
  const busy = formatBotReport({ claimed: 6, done: 3, ignored: 1, failed: 1, uncertain: 1, retry: 0 }, { events: 4, messages: 10, comments: 2, conversations: 1 });
  assert.ok(busy.includes("3 answered") && busy.includes("removed 4 finished event(s), 10 message(s), 2 comment(s), 1 empty conversation(s)"));
  assert.ok(busy.includes("see Admin > Inbox before replying by hand"));
});
