"use client";
// One pane of the demo: a caption bar and a same-origin <iframe> running one of the apps.
// On a phone only the selected pane shows; at lg every pane shows, and the phone pane sits in a
// phone bezel.
import { ExternalLink } from "lucide-react";
import { cx, focusRing } from "@/components/ui/cx";
import type { DemoPane as DemoPaneConfig } from "@/demo/demo-config";
import { t, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";

export interface DemoPaneProps {
  pane: DemoPaneConfig;
  /** Bumped by Reset demo: a new value remounts the frame, back on its first screen. */
  generation: number;
  selected: boolean;
  id: string;
  labelledBy: string;
}

export function DemoPane({ pane, generation, selected, id, labelledBy }: DemoPaneProps) {
  const [lang] = useLang();
  const title = t(pane.titleKey, lang);
  const phone = pane.id === "phone";
  return (
    <section
      role="tabpanel"
      id={id}
      aria-labelledby={labelledBy}
      className={cx(
        selected ? "flex" : "hidden lg:flex",
        "min-h-0 flex-1 flex-col gap-2 lg:flex-none",
        phone ? "lg:sticky lg:top-4 lg:row-span-2 lg:self-start" : "lg:h-[calc(50dvh-2rem)] lg:min-h-[420px]",
      )}
    >
      <div className={cx("flex min-h-11 items-center gap-2", phone && "lg:mx-auto lg:w-[399px]")}>
        <span
          aria-hidden
          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-extrabold text-white"
        >
          {pane.step}
        </span>
        <h2 className="min-w-0 flex-1 truncate text-sm font-bold">{title}</h2>
        <a
          href={pane.src}
          target="_blank"
          rel="noopener"
          aria-label={tf("demoOpenFull", lang, { name: title })}
          title={tf("demoOpenFull", lang, { name: title })}
          className={cx("flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface hover:text-ink", focusRing)}
        >
          <ExternalLink aria-hidden size={18} />
        </a>
      </div>
      <div
        className={cx(
          "flex min-h-0 flex-1 overflow-hidden rounded-2xl border border-line bg-bg",
          selected && "lg:ring-2 lg:ring-brand lg:ring-offset-2",
          // 375 × 760 screen in a 12px black bezel, never taller than the viewport.
          phone && "lg:mx-auto lg:h-[784px] lg:max-h-[calc(100dvh-5rem)] lg:w-[399px] lg:flex-none lg:rounded-[2.75rem] lg:border-[12px] lg:border-ink",
        )}
      >
        <iframe key={generation} src={pane.src} title={title} className="h-full w-full border-0" />
      </div>
    </section>
  );
}
