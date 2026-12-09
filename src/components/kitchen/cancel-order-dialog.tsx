"use client";
// Asks before cancelling a New (or, from live orders, PendingPayment) order. A modal <dialog> like MockPaySheet: the rest of the page is
// inert while it is open, focus starts on "Keep order", Escape keeps the order, and focus goes back
// to the opener. No reason field: one that is not stored would mislead staff.
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Order } from "@/domain/types";
import { t, tf, type Lang } from "@/i18n/dict";

export interface CancelOrderDialogProps {
  order: Order;
  tableName: string;
  lang: Lang;
  /** Replaces the default "already paid, refund at the counter" wording (live orders, PendingPayment). */
  body?: string;
  /** Cancels; the dialog shows busy until it settles. */
  onConfirm(): Promise<void>;
  onKeep(): void;
}

export function CancelOrderDialog({ order, tableName, lang, body, onConfirm, onKeep }: CancelOrderDialogProps) {
  const titleId = useId();
  const bodyId = useId();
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
  const keepRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null | undefined>(undefined);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Kept in a ref: a Strict Mode re-run must not take the focused Keep button for the opener.
    if (openerRef.current === undefined)
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const opener = openerRef.current;
    if (!dialog.open) dialog.showModal();
    keepRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      // The opener (the ticket's Cancel button) is gone when the order was cancelled.
      if (opener) setTimeout(() => opener.isConnected && opener.focus(), 0);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(e) => {
        // Escape: the parent unmounts the dialog; it is never closed behind React's back.
        e.preventDefault();
        if (!busyRef.current) onKeep();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md flex-col gap-4 rounded-2xl bg-bg p-5 text-ink open:flex backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-lg font-extrabold">
        {tf("cancelTitle", lang, { id: order.id, table: tableName })}
      </h2>
      <p id={bodyId} className="text-sm text-muted">
        {body ?? t("cancelBody", lang)}
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button ref={keepRef} variant="outline" className="flex-1" disabled={busy} onClick={onKeep}>
          {t("keepOrder", lang)}
        </Button>
        <Button
          variant="dark"
          className="flex-1"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void confirm()}
        >
          {t("cancelConfirm", lang)}
        </Button>
      </div>
    </dialog>
  );
}
