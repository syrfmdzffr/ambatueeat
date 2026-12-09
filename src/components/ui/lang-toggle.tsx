"use client";

import { t, type Lang } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { cx, focusRing } from "./cx";

const options: { lang: Lang; label: string }[] = [
  { lang: "en", label: "EN" },
  { lang: "bm", label: "BM" },
];

/** EN/BM segmented switch. The choice is shared app-wide and saved to localStorage. */
export function LangToggle({ className }: { className?: string }) {
  const [lang, setLang] = useLang();
  return (
    <div
      role="group"
      aria-label={t("language", lang)}
      className={cx("inline-flex rounded-full border border-line bg-surface p-0.5", className)}
    >
      {options.map((o) => {
        const on = o.lang === lang;
        return (
          <button
            key={o.lang}
            type="button"
            aria-pressed={on}
            onClick={() => setLang(o.lang)}
            className={cx(
              "min-h-11 min-w-11 rounded-full px-3 text-xs font-bold transition-colors",
              focusRing,
              on ? "bg-ink text-white" : "text-muted hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
