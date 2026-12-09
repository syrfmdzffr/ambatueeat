"use client";
// Stand-in for a tab whose screen lands in a later task. Shows the tab name.
import { t, type DictKey } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";

export function TabPlaceholder({ tab }: { tab: DictKey }) {
  const [lang] = useLang();
  return (
    <div className="px-5 pt-2 pb-6">
      <h1 className="text-[22px] leading-tight font-extrabold">{t(tab, lang)}</h1>
    </div>
  );
}
