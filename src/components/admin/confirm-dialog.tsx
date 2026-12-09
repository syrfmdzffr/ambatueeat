"use client";
// Asks before a destructive or final admin action. A modal <dialog> like CancelOrderDialog: the rest
// of the page is inert, focus starts on Cancel, Escape cancels, and focus goes back to the opener.
// A failed confirm keeps the dialog open and shows `error` in it.
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";

export interface ConfirmDialogProps {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Shown in the dialog (role="alert"), e.g. adminErrorText for a refused delete. */
  error?: string | null;
  /** The dialog shows busy until it settles; the caller closes it (onClose) when it succeeded. */
  onConfirm(): Promise<void>;
  onClose(): void;
}

export function ConfirmDialog({ title, body, confirmLabel, danger, error, onConfirm, onClose }: ConfirmDialogProps) {
  const [lang] = useLang();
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
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null | undefined>(undefined);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Kept in a ref: a Strict Mode re-run must not take the focused Cancel button for the opener.
    if (openerRef.current === undefined)
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const opener = openerRef.current;
    if (!dialog.open) dialog.showModal();
    cancelRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      // The opener (a row's Delete button) is gone when the row was deleted.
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
        if (!busyRef.current) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md flex-col gap-4 rounded-2xl bg-bg p-5 text-ink open:flex backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-lg font-extrabold">
        {title}
      </h2>
      <div id={bodyId} className="text-sm text-muted">
        {body}
      </div>
      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button ref={cancelRef} variant="outline" className="flex-1" disabled={busy} onClick={onClose}>
          {t("cancel", lang)}
        </Button>
        <Button
          variant={danger ? "dark" : "primary"}
          className="flex-1"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void confirm()}
        >
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
