"use client";
// The sidebar on narrow screens: a modal <dialog> from the left, like MockPaySheet. The rest of
// the page is inert while it is open; Escape, a backdrop click, the close button or a link click
// close it, and focus goes back to the opener (the Menu button).
import { X } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sidebar, type SidebarGroup } from "@/components/ui/sidebar";
import { t, type Lang } from "@/i18n/dict";

export interface NavDrawerProps {
  id?: string;
  groups: SidebarGroup[];
  activeHref: string;
  header?: ReactNode;
  lang: Lang;
  onClose(): void;
}

export function NavDrawer({ id, groups, activeHref, header, lang, onClose }: NavDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null | undefined>(undefined);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Kept in a ref: a Strict Mode re-run must not take the focused close button for the opener.
    if (openerRef.current === undefined)
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const opener = openerRef.current;
    if (!dialog.open) dialog.showModal();
    closeRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (opener) setTimeout(() => opener.isConnected && opener.focus(), 0);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      id={id}
      aria-label={t("adminTitle", lang)}
      onCancel={(e) => {
        // Escape: the parent unmounts the drawer; it is never closed behind React's back.
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // A click on the dialog box itself (not its content) is a click on the backdrop.
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-0 h-dvh max-h-none w-72 max-w-[85vw] flex-col bg-bg p-0 text-ink open:flex backdrop:bg-ink/40"
    >
      <div className="flex justify-end p-2">
        <Button ref={closeRef} variant="ghost" aria-label={t("closeMenu", lang)} onClick={onClose} className="min-w-11 px-0">
          <X aria-hidden size={20} />
        </Button>
      </div>
      <Sidebar
        groups={groups}
        activeHref={activeHref}
        header={header}
        label={t("adminTitle", lang)}
        onNavigate={onClose}
        className="w-full flex-1 overflow-y-auto border-r-0 pt-0"
      />
    </dialog>
  );
}
