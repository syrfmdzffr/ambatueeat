"use client";
// The diner's menu: search (which also understands "spicy, under RM15, no beef"), category
// chips, the shared-cart line, dish cards with Add / − n +, and a sticky "View cart" bar above
// the tab bar. With the AI build flag, words the rules did not understand can be handed to
// "Ask AI" (one request at a time, never per keystroke); its picks are badged like rule matches.
import { Search, Users, X } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";
import type { AssistantAnswer } from "@/assistant/ai-answer";
import { askMenu } from "@/assistant/ask-menu";
import { buttonClass } from "@/components/ui/button";
import { cx, focusRing } from "@/components/ui/cx";
import { Price } from "@/components/ui/price";
import { applyMenuQuery, describeMenuQuery, parseMenuQuery } from "@/domain/menu-query";
import type { Item } from "@/domain/types";
import { cartSummary, t, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { clientAiEnabled } from "@/lib/env";
import { AssistantSummary } from "./assistant-summary";
import { useDiner } from "./diner-context";
import { ItemCard } from "./item-card";
import { NoticeBanner } from "./notice-banner";
import { useMyLines } from "./use-my-lines";

/** The last Ask AI press: for which query, and its answer once it came back. */
interface AiAsk {
  query: string;
  answer: AssistantAnswer | "failed" | null;
}

export function MenuScreen() {
  const { view, me, items, categories, tableToken } = useDiner();
  const [lang] = useLang();
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const { qtyOf, setLine, notice } = useMyLines();
  const searchId = useId();
  const [aiAsk, setAiAsk] = useState<AiAsk | null>(null);
  const aiBusy = useRef(false);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );
  const parsed = useMemo(() => parseMenuQuery(query, items, categories), [query, items, categories]);
  const shown = useMemo(() => {
    const order = new Map(sortedCategories.map((c, i) => [c.id, i]));
    const inCategory = categoryId ? items.filter((i) => i.categoryId === categoryId) : items;
    // Stable sort keeps the store's order within a category.
    return [...inCategory].sort(
      (a, b) => (order.get(a.categoryId) ?? Infinity) - (order.get(b.categoryId) ?? Infinity),
    );
  }, [items, sortedCategories, categoryId]);

  // The AI's answer counts only for the query it was asked about.
  const asked = aiAsk !== null && aiAsk.query === query.trim() ? aiAsk : null;
  const aiAnswer = asked?.answer ?? null;
  const aiIds = aiAnswer !== null && aiAnswer !== "failed" && aiAnswer.source === "ai" ? aiAnswer.itemIds : null;

  const { matches, others: otherDishes } = useMemo(() => {
    if (aiIds) {
      // Only dishes on screen (this category, not archived) can be picked; any other id is ignored.
      const byId = new Map(shown.filter((i) => !i.archived).map((i) => [i.id, i]));
      const picked = [...new Set(aiIds)].flatMap((id) => byId.get(id) ?? []);
      const pickedIds = new Set(picked.map((i) => i.id));
      return { matches: picked, others: [...byId.values()].filter((i) => !pickedIds.has(i.id)) };
    }
    // Plain search (no constraint understood) is filterItems on the raw text, with no "others".
    return applyMenuQuery(shown, parsed, query, lang);
  }, [aiIds, shown, parsed, query, lang]);

  const aiOn = clientAiEnabled();
  const aiPicked = aiIds !== null;
  const assistant = parsed.assistant || aiPicked;
  const showSummary = assistant || (aiOn && parsed.unknown.length > 0);
  const aiBusyNow = asked !== null && asked.answer === null;
  let aiNotice: "limited" | "error" | null = null;
  if (aiAnswer === "failed") aiNotice = "error";
  else if (aiAnswer?.source === "rules" && aiAnswer.reason === "limited") aiNotice = "limited";
  else if (aiAnswer?.source === "rules" && (aiAnswer.reason === "error" || aiAnswer.reason === "unavailable"))
    aiNotice = "error";
  // After "limited" (or an AI answer) asking again for the same words is pointless; after an error it may work.
  const canAsk = aiOn && parsed.unknown.length > 0 && !aiPicked && aiNotice !== "limited";

  const askAi = () => {
    const q = query.trim();
    if (!canAsk || aiBusy.current || q === "") return;
    aiBusy.current = true;
    setAiAsk({ query: q, answer: null });
    askMenu(q)
      .then(
        (answer) => answer,
        () => "failed" as const,
      )
      .then((answer) => {
        aiBusy.current = false;
        setAiAsk((cur) => (cur && cur.query === q ? { query: q, answer } : cur));
      });
  };

  const chips: { id: string | null; label: string }[] = [
    { id: null, label: t("categoryAll", lang) },
    ...sortedCategories.map((c) => ({ id: c.id, label: lang === "bm" ? c.nameBm : c.nameEn })),
  ];
  const priceOf = new Map(items.map((i) => [i.id, i.priceSen]));
  const tableQty = view.lines.reduce((n, l) => n + l.qty, 0);
  const tableSubtotal = view.lines.reduce((sum, l) => sum + l.qty * (priceOf.get(l.itemId) ?? 0), 0);
  const others = view.participants.filter((p) => p.id !== me.id).map((p) => p.displayName);

  const renderCard = (item: Item, match: boolean) => (
    <ItemCard
      key={item.id}
      item={item}
      lang={lang}
      qty={qtyOf(item.id)}
      onChange={(qty) => void setLine(item.id, qty)}
      match={match}
    />
  );

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col gap-3 px-5 pt-1">
        <h1 className="text-[22px] leading-tight font-extrabold">{t("menuTitle", lang)}</h1>
        <div className="flex min-h-12 items-center gap-2.5 rounded-[14px] border-[1.5px] border-ink px-3.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
          <Search aria-hidden size={20} />
          <label htmlFor={searchId} className="sr-only">
            {t("searchAskPlaceholder", lang)}
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && canAsk) {
                e.preventDefault();
                askAi();
              }
            }}
            placeholder={t("searchAskExample", lang)}
            autoComplete="off"
            enterKeyHint="search"
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query !== "" ? (
            <button
              type="button"
              aria-label={t("clearSearch", lang)}
              onClick={() => {
                setQuery("");
                document.getElementById(searchId)?.focus();
              }}
              className={cx("-mr-2 flex size-11 flex-none items-center justify-center rounded-full hover:bg-surface", focusRing)}
            >
              <X aria-hidden size={20} />
            </button>
          ) : null}
        </div>
      </div>

      <div
        role="group"
        aria-label={t("categories", lang)}
        className="flex gap-2 overflow-x-auto border-b border-chip px-5 py-3"
      >
        {chips.map((chip) => {
          const on = chip.id === categoryId;
          return (
            <button
              key={chip.id ?? "all"}
              type="button"
              aria-pressed={on}
              onClick={() => setCategoryId(chip.id)}
              className={cx(
                "min-h-11 flex-none rounded-full border px-4 text-[13px] font-bold transition-colors",
                focusRing,
                on ? "border-ink bg-ink text-white" : "border-line bg-bg text-ink hover:bg-surface",
              )}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 px-5 py-3">
        {others.length > 0 ? (
          <p className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-xs text-ink">
            <Users aria-hidden size={16} className="flex-none" />
            {tf("sharedCart", lang, {
              n: others.length + 1,
              names: [t("you", lang), ...others].join(", "),
            })}
          </p>
        ) : null}

        <NoticeBanner notice={notice} items={items} lang={lang} />

        {showSummary ? (
          <AssistantSummary
            count={matches.length}
            chips={describeMenuQuery(parsed.query, lang)}
            ignored={parsed.unknown}
            lang={lang}
            source={aiPicked ? "ai" : "rules"}
            ai={
              aiOn
                ? { available: canAsk, busy: aiBusyNow, onAsk: askAi, notice: aiNotice }
                : undefined
            }
          />
        ) : null}

        {!assistant && matches.length === 0 ? (
          <div className="flex flex-col gap-1 py-8 text-center text-sm text-muted">
            <p>{tf("noResults", lang, { q: query.trim() })}</p>
            <p>{t("searchTryHint", lang)}</p>
          </div>
        ) : (
          matches.map((item) => renderCard(item, assistant))
        )}

        {assistant && otherDishes.length > 0 ? (
          <>
            <h2 className="pt-3 text-sm font-extrabold">{t("otherDishes", lang)}</h2>
            {otherDishes.map((item) => renderCard(item, false))}
          </>
        ) : null}
      </div>

      {tableQty > 0 ? (
        // Sticks just above the shell's tab bar (56px row + 1px border + the safe area).
        <div className="sticky bottom-[calc(57px+env(safe-area-inset-bottom))] z-10 bg-bg/95 px-5 py-2.5">
          <Link
            href={`/t/${tableToken}/cart`}
            className={buttonClass({
              variant: "primary",
              size: "lg",
              className: "w-full justify-between rounded-[14px] font-extrabold",
            })}
          >
            <span>{cartSummary(tableQty, lang)}</span>
            <Price sen={tableSubtotal} />
          </Link>
        </div>
      ) : null}
    </div>
  );
}
