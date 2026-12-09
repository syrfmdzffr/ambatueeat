"use client";

import { PartyPopper } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";

/** The table's session closed (every order served or cancelled). */
export function SessionEnded({ onStartNew }: { onStartNew(): Promise<void> }) {
  const [lang] = useLang();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function start() {
    setBusy(true);
    setFailed(false);
    try {
      await onStartNew();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-brand">
        <PartyPopper aria-hidden size={26} />
      </span>
      <h1 className="text-2xl font-extrabold">{t("sessionEndedTitle", lang)}</h1>
      <p className="max-w-xs text-muted">{t("sessionEndedBody", lang)}</p>
      <Button variant="dark" size="lg" className="mt-3" onClick={start} disabled={busy}>
        {t("startNewOrder", lang)}
      </Button>
      {failed ? (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {t("genericError", lang)}
        </p>
      ) : null}
    </div>
  );
}
