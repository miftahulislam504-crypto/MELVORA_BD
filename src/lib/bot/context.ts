import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultAiConfig } from "../ai/config";
import { runAi } from "../ai/router";
import { supabaseDeps } from "../ai/store";
import { submitOrder, type OrderNotice } from "../order-service";
import { replyToComment, sendMessengerMessage } from "./graph";
import type { BotContext } from "./process";
import { createBotStore, createEventQueue, loadBotSettings } from "./store";
import type { Env, FetchLike } from "./types";

/**
 * Wires the bot to the real database, the AI router and Meta. The webhook route (on Cloudflare) and the scheduled job
 * (GitHub Actions) both call this, so a reply is produced the same way in both.
 */

/** The AI is given less time than for a social caption: a person is waiting in Messenger, and a Worker has about 30 seconds after it answers Meta. */
export const BOT_AI_BUDGET_MS = 12_000;

export interface BotContextOptions {
  db: SupabaseClient;
  env: Env;
  siteUrl: string;
  /** Tells the team (Telegram). Must never throw. */
  alert: (text: string) => Promise<void>;
  /** Called once for each new order the bot places. */
  notifyOrder?: (notice: OrderNotice) => Promise<void>;
  fetchImpl?: FetchLike;
  now?: () => number;
}

export function buildBotContext(options: BotContextOptions): BotContext {
  const { db, env, fetchImpl } = options;
  const aiConfig = { ...defaultAiConfig(), budgetMs: BOT_AI_BUDGET_MS };
  const graph = { env, fetchImpl };
  return {
    store: createBotStore(db),
    queue: createEventQueue(db),
    loadSettings: () => loadBotSettings(db),
    siteUrl: options.siteUrl,
    now: options.now ?? Date.now,
    ai: (task, input) => runAi(task, input, { config: aiConfig, env, fetchImpl, ...supabaseDeps(db) }),
    sendComment: (platform, commentId, message) => replyToComment(platform, commentId, message, graph),
    sendMessage: (psid, reply) => sendMessengerMessage(psid, reply, graph),
    alert: options.alert,
    placeOrder: (body) =>
      submitOrder(
        { body, customerId: null },
        {
          createOrder: async (payload) => {
            const { data, error } = await db.rpc("create_order", { p: payload });
            if (error && !error.message.includes("ORDER_ERROR:")) console.error("[bot] order database error:", error.message);
            return { data, error: error ? { message: error.message } : null };
          },
          notify: options.notifyOrder,
        },
      ),
  };
}
