"use client";
// The diner's menu: search, category chips, the shared-cart line, dish cards with Add / − n +,
// and a sticky "View cart" bar above the tab bar.
import { Search, Users } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { cx, focusRing } from "@/components/ui/cx";
import { Price } from "@/components/ui/price";
import { isStoreError } from "@/data/store";
import { filterItems } from "@/domain/menu-filter";
import { t, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { useDiner } from "./diner-context";
import { ItemCard, itemName } from "./item-card";

type Notice = { kind: "soldOut"; itemId: string } | { kind: "generic" } | null;

export function MenuScreen() {
  const { view, me, items, categories, tableToken, run, refresh } = useDiner();
  const [lang] = useLang();
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  /** Quantities tapped but not yet saved, by item id, so quick taps count from what is shown. */
  const [pending, setPending] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<Notice>(null);
  /** Writes for one item run one after another, so they land in tap order. */
  const queues = useRef(new Map<string, Promise<void>>());
  const searchId = useId();

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );
  const shown = useMemo(() => {
    const order = new Map(sortedCategories.map((c, i) => [c.id, i]));
    const inCategory = categoryId ? items.filter((i) => i.categoryId === categoryId) : items;
    // Stable sort keeps the store's order within a category.
    const sorted = [...inCategory].sort(
      (a, b) => (order.get(a.categoryId) ?? Infinity) - (order.get(b.categoryId) ?? Infinity),
    );
    return filterItems(sorted, query, lang);
  }, [items, sortedCategories, categoryId, query, lang]);

  const myQty = new Map(view.lines.filter((l) => l.participantId === me.id).map((l) => [l.itemId, l.qty]));
  const priceOf = new Map(items.map((i) => [i.id, i.priceSen]));
  const tableQty = view.lines.reduce((n, l) => n + l.qty, 0);
  const tableSubtotal = view.lines.reduce((sum, l) => sum + l.qty * (priceOf.get(l.itemId) ?? 0), 0);
  const others = view.participants.filter((p) => p.id !== me.id).map((p) => p.displayName);

  function change(itemId: string, qty: number) {
    setNotice(null);
    setPending((p) => ({ ...p, [itemId]: qty }));
    const previous = queues.current.get(itemId) ?? Promise.resolve();
    const next = previous.then(async () => {
      try {
        // remarks undefined: the line keeps the remarks it already has.
        await run((s) => s.setCartLine(view.session.id, me.id, itemId, qty));
        await refresh();
        setPending((p) => (p[itemId] === qty ? withoutKey(p, itemId) : p));
      } catch (err) {
        setPending((p) => withoutKey(p, itemId));
        if (isStoreError(err, "SESSION_CLOSED")) return; // the shell shows the session-ended screen
        setNotice(isStoreError(err, "ITEM_UNAVAILABLE") ? { kind: "soldOut", itemId } : { kind: "generic" });
        await refresh().catch(() => undefined);
      }
    });
    queues.current.set(itemId, next);
  }

  const soldOutItem = notice?.kind === "soldOut" ? items.find((i) => i.id === notice.itemId) : undefined;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col gap-3 px-5 pt-1">
        <h1 className="text-[22px] leading-tight font-extrabold">{t("menuTitle", lang)}</h1>
        <div className="flex min-h-12 items-center gap-2.5 rounded-[14px] border-[1.5px] border-ink px-3.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
          <Search aria-hidden size={20} />
          <label htmlFor={searchId} className="sr-only">
            {t("searchPlaceholder", lang)}
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder", lang)}
            autoComplete="off"
            className="min-h-11 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
        </div>
      </div>

      <div
        role="group"
        aria-label={t("categories", lang)}
        className="flex gap-2 overflow-x-auto border-b border-chip px-5 py-3"
      >
        {[{ id: null, label: t("categoryAll", lang) }, ...sortedCategories.map((c) => ({ id: c.id, label: lang === "bm" ? c.nameBm : c.nameEn }))].map(
          (chip) => {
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
          },
        )}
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

        {notice ? (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-800">
            {soldOutItem
              ? tf("itemSoldOutNamed", lang, { item: itemName(soldOutItem, lang) })
              : t("genericError", lang)}
          </p>
        ) : null}

        {shown.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">{tf("noResults", lang, { q: query.trim() })}</p>
        ) : (
          shown.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              lang={lang}
              qty={pending[item.id] ?? myQty.get(item.id) ?? 0}
              onChange={(qty) => change(item.id, qty)}
            />
          ))
        )}
      </div>

      {tableQty > 0 ? (
        // Sticks just above the shell's tab bar (56px row + 1px border + the safe area).
        <div className="sticky bottom-[calc(57px+env(safe-area-inset-bottom))] z-10 bg-bg/95 px-5 py-2.5">
          <Link
            href={`/t/${tableToken}/cart`}
            className={buttonClass({ variant: "primary", size: "lg", className: "w-full justify-between rounded-[14px] font-extrabold" })}
          >
            <span>{tf("cartSummary", lang, { n: tableQty })}</span>
            <Price sen={tableSubtotal} />
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}
