"use client";
// The menu assistant's one-line summary of what it understood: "2 dishes match · Spicy ·
// Up to RM 15.00 · No beef", the words it ignored, and (with the AI build flag) "Ask AI".
import { Sparkles } from "lucide-react";
import type { JSX } from "react";
import { Button } from "@/components/ui/button";
import { t, tf, type Lang } from "@/i18n/dict";

export interface AssistantSummaryProps {
  /** Matching dishes on screen. */
  count: number;
  /** describeMenuQuery's chips, in the diner's language. */
  chips: string[];
  /** Words neither the rules nor the menu understood. */
  ignored: string[];
  lang: Lang;
  /** Who chose the matches: the rules, or the AI fallback. */
  source: "rules" | "ai";
  ai?: { available: boolean; busy: boolean; onAsk(): void; notice: "limited" | "error" | null };
}

function countText(count: number, source: "rules" | "ai", lang: Lang): string {
  if (source === "ai") return count === 1 ? t("aiPickedOne", lang) : tf("aiPicked", lang, { n: count });
  return count === 1 ? t("matchCountOne", lang) : tf("matchCount", lang, { n: count });
}

export function AssistantSummary({ count, chips, ignored, lang, source, ai }: AssistantSummaryProps): JSX.Element {
  const line = [countText(count, source, lang), ...(source === "rules" ? chips : [])].join(" · ");
  const canAsk = ai?.available === true && ignored.length > 0 && source === "rules";
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2.5">
      <div role="status" aria-live="polite" className="flex min-w-0 flex-col gap-0.5">
        <p className="text-sm font-bold">{line}</p>
        {ignored.length > 0 && source === "rules" ? (
          <p className="text-xs text-muted">{tf("ignoredWords", lang, { words: ignored.join(", ") })}</p>
        ) : null}
        {ai?.notice ? (
          <p className="text-xs text-muted">{t(ai.notice === "limited" ? "aiLimited" : "aiError", lang)}</p>
        ) : null}
      </div>
      {canAsk ? (
        <Button variant="dark" disabled={ai.busy} aria-busy={ai.busy} onClick={ai.onAsk}>
          <Sparkles aria-hidden size={16} />
          {t("askAi", lang)}
        </Button>
      ) : null}
    </div>
  );
}
