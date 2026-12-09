"use client";
// One person's share on the bill: avatar initial (yellow for me), name, their dishes (by item),
// the amount and Paid / Not paid, plus "Pay for {name}" for someone else's unpaid share.
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Price } from "@/components/ui/price";
import type { BillShare, Participant } from "@/domain/types";
import { t, tf, type Lang } from "@/i18n/dict";

export interface ShareRowProps {
  share: BillShare;
  participant: Participant;
  isMe: boolean;
  /** The person's dish names (by-item split); "" for none. */
  itemsLabel: string;
  lang: Lang;
  /** Shown as "Pay for {name}" while the share is unpaid. */
  onPay?(): void;
  /** Disables the pay button (a payment is in progress). */
  payDisabled?: boolean;
}

export function ShareRow({ share, participant, isMe, itemsLabel, lang, onPay, payDisabled }: ShareRowProps) {
  const nameId = useId();
  const name = isMe ? t("you", lang) : participant.displayName;
  const paid = share.paidAt !== null;
  const initial = participant.displayName.trim().charAt(0).toUpperCase() || "?";
  return (
    <li aria-labelledby={nameId} className="flex flex-col gap-2 border-t border-chip py-2.5">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className={cx(
            "flex size-8 flex-none items-center justify-center rounded-full text-xs font-extrabold",
            isMe ? "bg-brand text-ink" : paid ? "bg-ink text-white" : "bg-chip text-ink",
          )}
        >
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <p id={nameId} className="text-sm font-bold">
            {name}
          </p>
          {itemsLabel ? <p className="truncate text-xs text-muted">{itemsLabel}</p> : null}
        </div>
        <div className="text-right">
          <Price sen={share.amountSen} className="block text-sm font-extrabold" />
          <span className={cx("text-xs font-bold", paid ? "text-green-700" : "text-red-700")}>
            {t(paid ? "paid" : "notPaid", lang)}
          </span>
        </div>
      </div>
      {!paid && onPay ? (
        <Button variant="ghost" className="self-end underline" disabled={payDisabled} onClick={onPay}>
          {tf("payFor", lang, { name: participant.displayName })}
        </Button>
      ) : null}
    </li>
  );
}
