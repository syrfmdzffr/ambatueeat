"use client";
// The demo's numbered 1-2-3 guide. It is a tablist: on a phone each step shows its pane; on a
// desktop (lg) all panes show and the selected step is the one ringed in yellow.
import { useRef, type KeyboardEvent } from "react";
import { cx, focusRing } from "@/components/ui/cx";
import { DEMO_PANES, type DemoPaneId } from "@/demo/demo-config";
import { t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";

export interface DemoGuideProps {
  selected: DemoPaneId;
  onSelect(id: DemoPaneId): void;
  /** The id of the tabpanel a step controls. */
  panelIdFor(id: DemoPaneId): string;
  /** The id of a step's tab (the panel's aria-labelledby). */
  tabIdFor(id: DemoPaneId): string;
}

export function DemoGuide({ selected, onSelect, panelIdFor, tabIdFor }: DemoGuideProps) {
  const [lang] = useLang();
  const tabs = useRef(new Map<DemoPaneId, HTMLButtonElement>());

  // Arrow keys, Home and End move between steps (and select them), as in a tablist.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = DEMO_PANES.findIndex((p) => p.id === selected);
    const last = DEMO_PANES.length - 1;
    const next =
      e.key === "ArrowRight" ? (i === last ? 0 : i + 1)
      : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    if (next === null) return;
    e.preventDefault();
    const id = DEMO_PANES[next].id;
    onSelect(id);
    tabs.current.get(id)?.focus();
  }

  return (
    <div role="tablist" aria-label={t("demoSteps", lang)} className="grid grid-cols-3 gap-2" onKeyDown={onKeyDown}>
      {DEMO_PANES.map((pane) => {
        const on = pane.id === selected;
        const hintId = `${tabIdFor(pane.id)}-hint`;
        return (
          <button
            key={pane.id}
            ref={(el) => {
              if (el) tabs.current.set(pane.id, el);
              else tabs.current.delete(pane.id);
            }}
            type="button"
            role="tab"
            id={tabIdFor(pane.id)}
            aria-selected={on}
            aria-controls={panelIdFor(pane.id)}
            aria-describedby={hintId}
            tabIndex={on ? 0 : -1}
            onClick={() => onSelect(pane.id)}
            className={cx(
              "flex min-h-11 flex-col items-center gap-1 rounded-xl border bg-bg p-2 text-center transition-colors",
              "sm:flex-row sm:items-start sm:gap-3 sm:p-3 sm:text-left",
              focusRing,
              on ? "border-ink" : "border-line hover:border-muted",
            )}
          >
            <span
              className={cx(
                "flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-extrabold",
                on ? "bg-brand text-ink" : "bg-ink text-white",
              )}
            >
              {pane.step}
            </span>{" "}
            <span className="flex min-w-0 flex-col gap-0.5 break-words">
              <span className="text-sm leading-tight font-bold">{t(pane.nameKey, lang)}</span>
              <span id={hintId} className="hidden text-sm text-muted sm:block">
                {t(pane.hintKey, lang)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
