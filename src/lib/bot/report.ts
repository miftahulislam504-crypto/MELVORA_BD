import type { BatchResult } from "./process";

/** The plain-text summary the scheduled job prints and shows on the GitHub run page. */
export function formatBotReport(total: BatchResult, pruned: Record<string, number> | null): string {
  const lines = [`Bot: ${total.claimed} event(s) taken: ${total.done} answered, ${total.ignored} nothing to do, ${total.retry} to try again, ${total.uncertain} unsure, ${total.failed} failed.`];
  if (pruned) lines.push(`Clean-up: removed ${pruned.events ?? 0} finished event(s), ${pruned.messages ?? 0} message(s), ${pruned.comments ?? 0} comment(s), ${pruned.conversations ?? 0} empty conversation(s).`);
  if (total.uncertain > 0) lines.push("Some replies may or may not have gone out: see Admin > Inbox before replying by hand.");
  return lines.join("\n");
}
