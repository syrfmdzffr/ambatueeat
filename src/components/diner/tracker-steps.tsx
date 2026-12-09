// The order's progress as in Tracker.dc.html: done = black dot with a tick, now = yellow,
// next = grey ring, joined by a line that is black after a done step. Times in Malaysia time.
import { Check } from "lucide-react";
import { cx } from "@/components/ui/cx";
import { formatClock, type TrackerStep, type TrackerStepKey } from "@/domain/tracker";
import { t, type DictKey, type Lang } from "@/i18n/dict";

export const STEP_LABEL: Record<TrackerStepKey, DictKey> = {
  paid: "statusPaid",
  received: "statusReceived",
  cooking: "statusCooking",
  ready: "statusReady",
  served: "statusServed",
};

export function TrackerSteps({ steps, lang }: { steps: TrackerStep[]; lang: Lang }) {
  return (
    <ol aria-label={t("orderSteps", lang)} className="flex flex-col">
      {steps.map((s, i) => (
        <li
          key={s.key}
          data-state={s.state}
          aria-current={s.state === "now" ? "step" : undefined}
          className="flex gap-3.5"
        >
          <div className="flex flex-col items-center">
            <span
              aria-hidden
              className={cx(
                "flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-white",
                s.state === "done" && "border-ink bg-ink",
                s.state === "now" && "border-brand bg-brand",
                s.state === "next" && "border-[#D4D4D4] bg-bg",
              )}
            >
              {s.state === "done" ? <Check size={14} strokeWidth={3} /> : null}
            </span>
            {i < steps.length - 1 ? (
              <span aria-hidden className={cx("h-[22px] w-0.5", s.state === "done" ? "bg-ink" : "bg-line")} />
            ) : null}
          </div>
          <div className="pt-[3px]">
            <p className={cx("text-sm", s.state === "now" ? "font-extrabold" : "font-semibold", s.state === "next" && "text-muted")}>
              {t(STEP_LABEL[s.key], lang)}
            </p>
            {s.at ? <p className="text-xs text-muted">{formatClock(s.at, lang)}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
