"use client";
// The simulated payment step (MockPay): a bottom sheet with the amount, Pay now and Cancel.
// No real money moves; it exists only with the mock payment provider. A modal <dialog>: the rest
// of the page is inert while it is open, Escape cancels, and focus goes back to the opener.
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Price } from "@/components/ui/price";
import { t, type Lang } from "@/i18n/dict";

export interface MockPaySheetProps {
  amountSen: number;
  lang: Lang;
  /** Pays; the sheet shows busy until it settles. */
  onConfirm(): Promise<void>;
  onCancel(): void;
}

export function MockPaySheet({ amountSen, lang, onConfirm, onCancel }: MockPaySheetProps) {
  const titleId = useId();
  const noteId = useId();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function confirm() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null | undefined>(undefined);

  // Before paint, so the sheet never shows for a frame as a non-modal box. Whatever had focus when
  // the sheet opened (the Pay button) gets it back when the sheet goes away.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Kept in a ref: a Strict Mode re-run must not take the focused Pay now button for the opener.
    if (openerRef.current === undefined)
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const opener = openerRef.current;
    if (!dialog.open) dialog.showModal();
    confirmRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      // After this commit, so the opener is no longer disabled by the open sheet.
      if (opener) setTimeout(() => opener.isConnected && opener.focus(), 0);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={noteId}
      onCancel={(e) => {
        // Escape: the parent unmounts the sheet; it is never closed behind React's back.
        e.preventDefault();
        if (!busyRef.current) onCancel();
      }}
      className="mx-auto mt-auto mb-0 w-full open:flex max-w-md flex-col gap-4 rounded-t-3xl bg-bg px-5 pt-5 pb-8 text-ink backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-lg font-extrabold">
        {t("mockPayTitle", lang)}
      </h2>
      <p id={noteId} className="text-sm text-muted">
        {t("mockPayNote", lang)}
      </p>
      <Price sen={amountSen} className="text-3xl font-extrabold" />
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" disabled={busy} onClick={onCancel}>
          {t("cancel", lang)}
        </Button>
        <Button
          ref={confirmRef}
          variant="primary"
          className="flex-1 font-extrabold"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void confirm()}
        >
          {t("payNow", lang)}
        </Button>
      </div>
    </dialog>
  );
}
