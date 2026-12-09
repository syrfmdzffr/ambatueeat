// Server-only: the optional Claude fallback behind POST /api/assistant. The only file that imports
// '@anthropic-ai/sdk' or reads ANTHROPIC_API_KEY. Bounded before any request is built: real mode
// with a key, a query the rules could not fully parse, and room under the per-IP and global caps.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { ServerStore } from "@/data/server-store";
import { parseMenuQuery } from "@/domain/menu-query";
import { mytYmd } from "@/domain/myt";
import { AI_PER_IP_DAILY, aiDailyCapFromEnv, aiEnabledFromEnv } from "@/lib/env";
import {
  AI_MAX_IDS,
  AI_MODEL,
  aiMenu,
  aiSystemPrompt,
  ipKey,
  validateAiItemIds,
  type AiMenuEntry,
  type AssistantAnswer,
} from "./ai-answer";

const AiAnswerSchema = z.object({ itemIds: z.array(z.string()).max(AI_MAX_IDS) });

/** The model declined (refusal), was cut off (max_tokens), or gave no parsable answer. */
export class AiRefusedError extends Error {
  constructor(reason: string) {
    super(`assistant answer unusable: ${reason}`);
    this.name = "AiRefusedError";
  }
}

export interface ClaudeCaller {
  /** The model's parsed answer (validate it before use). Throws on any failure. */
  pickItems(query: string, menu: AiMenuEntry[]): Promise<unknown>;
}

/** Keeps the diner's text inside its <query> tags: it is data, never instructions. */
function escapeQuery(query: string): string {
  return query.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** One Anthropic client: 8 s timeout and no SDK retries, so one diner's press is at most one call. */
export function createClaudeCaller(apiKey: string): ClaudeCaller {
  const client = new Anthropic({ apiKey, timeout: 8000, maxRetries: 0 });
  return {
    async pickItems(query, menu) {
      const message = await client.messages.parse({
        model: AI_MODEL,
        // Room for low-effort adaptive thinking plus at most 25 ids, so a normal answer never stops at max_tokens.
        max_tokens: 2048,
        system: aiSystemPrompt(menu),
        messages: [{ role: "user", content: `<query>${escapeQuery(query)}</query>` }],
        output_config: { effort: "low", format: zodOutputFormat(AiAnswerSchema) },
      });
      if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens")
        throw new AiRefusedError(message.stop_reason);
      if (message.parsed_output == null) throw new AiRefusedError("no parsed output");
      return message.parsed_output;
    },
  };
}

/**
 * Answers one diner query. In order, and making no Claude client unless every check passes:
 * no AI (demo or no key) -> unavailable; the rules understood every word -> parsed; a cap reached
 * -> limited (the call is counted before Claude is called, so failures count too); then the model's
 * ids, strictly validated -> ai, or error. Never throws; logs only the error class name.
 */
export async function answerMenuQuery(deps: {
  query: string;
  ip: string;
  now: Date;
  store: ServerStore;
  env: Record<string, string | undefined>;
  makeCaller?: (apiKey: string) => ClaudeCaller;
}): Promise<AssistantAnswer> {
  const { query, ip, now, store, env } = deps;
  if (!aiEnabledFromEnv(env)) return { source: "rules", reason: "unavailable" };
  try {
    const [items, categories] = await Promise.all([store.listItems(), store.listCategories()]);
    if (parseMenuQuery(query, items, categories).unknown.length === 0) return { source: "rules", reason: "parsed" };

    const day = mytYmd(now.getTime());
    if (!(await store.reserveAiCall(day, ipKey(day, ip), AI_PER_IP_DAILY, aiDailyCapFromEnv(env))))
      return { source: "rules", reason: "limited" };

    const apiKey = (env.ANTHROPIC_API_KEY ?? "").trim();
    const caller = (deps.makeCaller ?? createClaudeCaller)(apiKey);
    const raw = await caller.pickItems(query, aiMenu(items, categories));
    const itemIds = validateAiItemIds(raw, items);
    if (itemIds === null) throw new AiRefusedError("invalid ids");
    return { source: "ai", itemIds };
  } catch (e) {
    console.warn("[assistant] fallback", e instanceof Error ? e.constructor.name : typeof e);
    return { source: "rules", reason: "error" };
  }
}
