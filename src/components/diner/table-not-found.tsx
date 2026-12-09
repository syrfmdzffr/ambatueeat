"use client";

import { SearchX } from "lucide-react";
import { t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";

/** The QR token matches no table. No tab bar: there is nothing to order from. */
export function TableNotFound() {
  const [lang] = useLang();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-chip">
        <SearchX aria-hidden size={26} />
      </span>
      <h1 className="text-2xl font-extrabold">{t("tableNotFoundTitle", lang)}</h1>
      <p className="max-w-xs text-muted">{t("tableNotFoundBody", lang)}</p>
    </div>
  );
}
