"use client";

import { useRef, type KeyboardEvent } from "react";
import { cx, focusRing } from "@/components/ui/cx";
import { ROLES } from "@/domain/permissions";
import { roleLabel, t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { useStaff } from "./staff-context";

/**
 * Demo mode only: "View as" Owner / Full-time / Part-time. Changes what the admin shows; there is
 * no sign-in in demo mode and nothing is enforced. A radio group: arrow keys move and select.
 */
export function RoleSwitcher({ className }: { className?: string }) {
  const [lang] = useLang();
  const staff = useStaff();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  if (!staff.demo) return null;
  const current = staff.staff?.role ?? "Owner";

  function onKeyDown(e: KeyboardEvent, index: number) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = (index + step + ROLES.length) % ROLES.length;
    staff.setDemoRole(ROLES[next]);
    buttons.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={t("viewAs", lang)}
      className={cx("inline-flex items-center gap-1 rounded-full border border-line bg-surface p-0.5", className)}
    >
      {ROLES.map((role, i) => {
        const on = role === current;
        return (
          <button
            key={role}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => staff.setDemoRole(role)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cx(
              "min-h-11 rounded-full px-3 text-xs font-bold whitespace-nowrap transition-colors",
              focusRing,
              on ? "bg-brand text-ink" : "text-muted hover:text-ink",
            )}
          >
            {roleLabel(role, lang)}
          </button>
        );
      })}
    </div>
  );
}
