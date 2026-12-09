"use client";

import { Minus, Plus } from "lucide-react";
import { cx, focusRing } from "@/components/ui/cx";
import { MAX_QTY } from "@/domain/limits";
import { tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";

export interface QtyStepperProps {
  qty: number;
  /** The dish name; the buttons read "Add one {label}" / "Remove one {label}". */
  label: string;
  /** Called with qty - 1 or qty + 1. At 1, "−" asks for 0 (remove). */
  onChange(qty: number): void;
  disabled?: boolean;
  /** Highest qty "+" may reach. Defaults to MAX_QTY. */
  max?: number;
}

const stepButton = cx(
  "flex size-11 items-center justify-center rounded-[10px] transition-colors",
  "disabled:cursor-not-allowed disabled:opacity-40",
  focusRing,
);

/** − qty + with 44px buttons. */
export function QtyStepper({ qty, label, onChange, disabled = false, max = MAX_QTY }: QtyStepperProps) {
  const [lang] = useLang();
  return (
    <div
      role="group"
      aria-label={tf("quantityOf", lang, { item: label })}
      className="inline-flex items-center rounded-xl bg-ink text-white"
    >
      <button
        type="button"
        aria-label={tf("decrease", lang, { item: label })}
        disabled={disabled || qty <= 0}
        onClick={() => onChange(qty - 1)}
        className={cx(stepButton, "hover:bg-white/15")}
      >
        <Minus aria-hidden size={18} />
      </button>
      <span aria-live="polite" className="min-w-7 text-center text-sm font-extrabold tabular-nums">
        {qty}
      </span>
      <button
        type="button"
        aria-label={tf("increase", lang, { item: label })}
        disabled={disabled || qty >= max}
        onClick={() => onChange(qty + 1)}
        className={cx(stepButton, "hover:bg-white/15")}
      >
        <Plus aria-hidden size={18} />
      </button>
    </div>
  );
}
