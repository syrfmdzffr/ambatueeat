"use client";
// The one-screen live demo: the diner app on a phone, the kitchen board and the owner dashboard,
// each a same-origin <iframe>, all live off this visitor's own browser store. Reset demo puts a
// fresh seed in the store (every frame hears demo.reset) and remounts the frames.
import { Code2, RotateCcw, UtensilsCrossed } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { buttonClass, Button } from "@/components/ui/button";
import { LangToggle } from "@/components/ui/lang-toggle";
import { useStore } from "@/data/store-provider";
import { DEMO_PANES, REPO_URL, resetDemo, type DemoPaneId } from "@/demo/demo-config";
import { t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { DemoGuide } from "./demo-guide";
import { DemoPane } from "./demo-pane";

const STATUS_MS = 5_000;

export function DemoStage() {
  const [lang] = useLang();
  const store = useStore();
  const base = useId();
  const [selected, setSelected] = useState<DemoPaneId>("phone");
  const [generation, setGeneration] = useState(0);
  const [resetDone, setResetDone] = useState(false);
  const statusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (statusTimer.current !== null) clearTimeout(statusTimer.current);
  }, []);

  const selectedPane = DEMO_PANES.find((p) => p.id === selected) ?? DEMO_PANES[0];
  const panelIdFor = (id: DemoPaneId) => `${base}-panel-${id}`;
  const tabIdFor = (id: DemoPaneId) => `${base}-tab-${id}`;

  function onReset() {
    if (!resetDemo(store)) return;
    setGeneration((g) => g + 1);
    setResetDone(true);
    if (statusTimer.current !== null) clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setResetDone(false), STATUS_MS);
  }

  return (
    <div className="flex h-dvh flex-col bg-bg lg:h-auto lg:min-h-dvh">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 lg:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-ink">
            <UtensilsCrossed aria-hidden size={22} strokeWidth={2.4} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-muted">AmbatueEat</p>
            <h1 className="text-lg leading-tight font-extrabold sm:text-xl">{t("demoTitle", lang)}</h1>
          </div>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <LangToggle className="mr-auto sm:mr-0" />
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ variant: "outline", className: "min-w-11 px-3" })}
          >
            <Code2 aria-hidden size={18} />
            <span className="sr-only sm:not-sr-only">{t("demoViewCode", lang)}</span>
          </a>
          <Button onClick={onReset}>
            <RotateCcw aria-hidden size={18} />
            {t("demoReset", lang)}
          </Button>
        </div>
        <p className="w-full text-sm text-muted">{t("demoIntro", lang)}</p>
        <p role="status" className="w-full text-sm font-semibold">
          {resetDone ? t("demoResetDone", lang) : ""}
        </p>
      </header>
      <main className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:gap-4 lg:p-6">
        <DemoGuide selected={selected} onSelect={setSelected} panelIdFor={panelIdFor} tabIdFor={tabIdFor} />
        {/* Below sm the step cards hide their hints, so the selected step's hint shows here. */}
        <p data-testid="demo-step-hint" className="text-sm text-muted sm:hidden">
          {t(selectedPane.hintKey, lang)}
        </p>
        <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(360px,400px)_1fr] lg:items-start lg:gap-x-6 lg:gap-y-4">
          {/* DOM order is step order, so keyboard users meet the panes 1, 2, 3. */}
          {DEMO_PANES.map((pane) => (
            <DemoPane
              key={pane.id}
              pane={pane}
              generation={generation}
              selected={pane.id === selected}
              id={panelIdFor(pane.id)}
              labelledBy={tabIdFor(pane.id)}
            />
          ))}
        </div>
      </main>
    </div>
  );
}
