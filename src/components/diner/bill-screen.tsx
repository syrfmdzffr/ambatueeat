"use client";
// The Bill tab: the session's newest unpaid order, how it is split (by item, equally, or one
// pays), each person's share, and paying a share (MockPay sheet, or a redirect to ToyyibPay).
// A share shows Paid only when the store says so: ToyyibPay's return URL (?share=&status_id=)
// only picks the message shown while the server confirms the payment.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cx, focusRing } from "@/components/ui/cx";
import { isStoreError } from "@/data/store";
import { formatRM } from "@/domain/money";
import type { BillShare, Item, Order, Participant, SplitMethod } from "@/domain/types";
import { t, tf, type DictKey, type Lang } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { createPaymentProvider } from "@/payments/provider";
import { useDiner } from "./diner-context";
import { itemName } from "./item-card";
import { MockPaySheet } from "./mock-pay-sheet";
import { ShareRow } from "./share-row";
import { TotalsTable } from "./totals-table";

/** Orders that were paid and went to the kitchen. */
const SENT_TO_KITCHEN: readonly Order["status"][] = ["New", "Cooking", "Ready", "Served"];

const SPLITS: { method: SplitMethod; label: DictKey }[] = [
  { method: "byItem", label: "splitByItem" },
  { method: "equal", label: "splitEqual" },
  { method: "onePays", label: "splitOnePays" },
];

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface BillScreenProps {
  /** The mock "processing" pause; tests pass one that resolves at once. */
  delay?: (ms: number) => Promise<void>;
  /** Leaves for the payment page; defaults to window.location.assign. */
  assign?: (url: string) => void;
}

export function BillScreen({ delay = wait, assign }: BillScreenProps = {}) {
  const { orders, sharesByOrder, view, me, items, tableToken, paymentKind, run, refresh } = useDiner();
  const [lang] = useLang();
  const params = useSearchParams();
  const [splitting, setSplitting] = useState(false);
  const splittingRef = useRef(false);
  /** The share whose mock sheet is open. */
  const [sheet, setSheet] = useState<BillShare | null>(null);
  /** A redirect payment is starting (or the page is leaving for it). */
  const [redirecting, setRedirecting] = useState(false);
  const payingRef = useRef(false);
  const [failed, setFailed] = useState(false);
  /**
   * The order whose split the store refused with SPLIT_LOCKED. In real mode a share with a ToyyibPay
   * bill (a payment in progress) locks the split before anything shows as paid.
   */
  const [lockedOrderId, setLockedOrderId] = useState<string | null>(null);

  // Back from the payment page through the back/forward cache: allow paying again.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      payingRef.current = false;
      setRedirecting(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const order =
    orders.find((o) => o.status === "PendingPayment") ?? orders.find((o) => SENT_TO_KITCHEN.includes(o.status));

  if (!order)
    return (
      <Screen lang={lang}>
        <p className="rounded-xl border border-line bg-surface px-4 py-6 text-center text-sm text-muted">
          {t("noBill", lang)}
        </p>
      </Screen>
    );

  if (order.status !== "PendingPayment")
    return (
      <Screen lang={lang}>
        <TotalsTable totals={order} lang={lang} />
        <p role="status" className="rounded-xl bg-brand-50 px-4 py-4 text-center font-bold">
          {t("sentToKitchen", lang)}
        </p>
        <Link href={`/t/${tableToken}/order`} className={buttonClass({ variant: "dark", size: "lg", className: "w-full" })}>
          {t("navMyOrder", lang)}
        </Link>
      </Screen>
    );

  const pendingOrder = order;
  const shares = sharesByOrder[order.id] ?? [];
  const method = shares[0]?.method ?? null;
  // A 0-sen share is paid by nobody and does not lock the split (as in the stores).
  const locked = lockedOrderId === order.id || shares.some((s) => s.paidAt !== null && s.amountSen > 0);
  const paying = sheet !== null || redirecting;
  const myShare = shares.find((s) => s.participantId === me.id) ?? null;
  // Mine first, then the others in split order.
  const listed = myShare ? [myShare, ...shares.filter((s) => s !== myShare)] : shares;
  const unpaid = shares.filter((s) => s.paidAt === null).length;
  const participants = [me, ...view.participants.filter((p) => p.id !== me.id)];
  const byId = new Map(view.participants.map((p) => [p.id, p]));
  const itemsById = new Map(items.map((i) => [i.id, i]));

  // ToyyibPay's return URL: a message only, for a share of this order that is still unpaid.
  const returned = shares.find((s) => s.id === params.get("share"));
  const status = params.get("status_id");
  const processing = !!returned && returned.paidAt === null && (status === "1" || status === "2");
  const returnFailed = !!returned && returned.paidAt === null && status === "3";
  // The cart sends here with ?notice=taken when someone else at the table checked out first.
  const takenNotice = params.get("notice") === "taken";

  async function changeSplit(next: SplitMethod, payerId?: string) {
    if (splittingRef.current || locked) return;
    splittingRef.current = true;
    setSplitting(true);
    setFailed(false);
    try {
      await run((s) => s.setBillShares(pendingOrder.id, next, next === "onePays" ? (payerId ?? me.id) : undefined));
    } catch (err) {
      if (isStoreError(err, "SESSION_CLOSED")) return; // the shell shows the session-ended screen
      // SPLIT_LOCKED: someone paid, or started paying, first. BAD_TRANSITION: the order moved on.
      // The refresh shows what it can; the lock itself is remembered for the hint.
      if (isStoreError(err, "SPLIT_LOCKED")) setLockedOrderId(pendingOrder.id);
      else if (!isStoreError(err, "BAD_TRANSITION")) setFailed(true);
    } finally {
      splittingRef.current = false;
      setSplitting(false);
    }
    await refresh().catch(() => undefined);
  }

  async function payFailed(err: unknown) {
    if (isStoreError(err, "SESSION_CLOSED")) return;
    // BAD_TRANSITION: already paid by someone else, or the order moved on. NOT_FOUND: the share was
    // replaced by a new split meanwhile. Either way the refresh shows the current bill.
    if (!isStoreError(err, "BAD_TRANSITION") && !isStoreError(err, "NOT_FOUND")) {
      console.error("[diner] payment failed", err);
      setFailed(true);
    }
    await refresh().catch(() => undefined);
  }

  async function pay(share: BillShare) {
    if (payingRef.current) return;
    setFailed(false);
    if (paymentKind === "mock") {
      setSheet(share);
      return;
    }
    payingRef.current = true;
    setRedirecting(true);
    try {
      const start = await run((s) => createPaymentProvider(paymentKind, s).startSharePayment(share, { tableToken }));
      if (start.kind === "redirect") {
        (assign ?? ((url: string) => window.location.assign(url)))(start.url);
        return; // stays busy while the page leaves
      }
      payingRef.current = false;
      setRedirecting(false);
      await refresh().catch(() => undefined);
    } catch (err) {
      payingRef.current = false;
      setRedirecting(false);
      await payFailed(err);
    }
  }

  async function confirmMock(share: BillShare) {
    await delay(800);
    try {
      await run((s) => createPaymentProvider("mock", s).startSharePayment(share, { tableToken }));
    } catch (err) {
      setSheet(null);
      await payFailed(err);
      return;
    }
    setSheet(null);
    await refresh().catch(() => undefined);
  }

  return (
    <Screen lang={lang}>
      <TotalsTable totals={order} lang={lang} />

      {failed || returnFailed ? (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-800">
          {t(returnFailed ? "paymentFailed" : "genericError", lang)}
        </p>
      ) : null}
      {takenNotice ? (
        <p role="status" className="rounded-xl bg-brand-50 px-3 py-2.5 text-sm font-semibold">
          {t("orderTakenByOther", lang)}
        </p>
      ) : null}
      {processing ? (
        <p role="status" className="rounded-xl bg-brand-50 px-3 py-2.5 text-sm font-semibold">
          {t("paymentProcessing", lang)}
        </p>
      ) : null}

      <Card className="flex flex-col px-[18px] py-4">
        <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 className="text-base font-extrabold">{t("splitTitle", lang)}</h2>
          <span className="text-xs text-muted">{tf("totalInclService", lang, { total: formatRM(order.totalSen) })}</span>
        </div>

        <div role="group" aria-label={t("splitTitle", lang)} className="mb-3 flex gap-1.5">
          {SPLITS.map((s) => (
            <SegmentButton
              key={s.method}
              pressed={method === s.method}
              disabled={locked || splitting || paying}
              onClick={() => {
                if (method !== s.method) void changeSplit(s.method);
              }}
            >
              {t(s.label, lang)}
            </SegmentButton>
          ))}
        </div>

        {locked ? <p className="mb-3 text-xs font-semibold text-muted">{t("splitLocked", lang)}</p> : null}

        {method === "onePays" && !locked ? (
          <PayerPicker
            participants={participants}
            meId={me.id}
            payerId={shares[0]?.participantId ?? null}
            lang={lang}
            disabled={splitting || paying}
            onPick={(id) => void changeSplit("onePays", id)}
          />
        ) : null}

        {shares.length === 0 ? (
          <p className="border-t border-chip pt-3 text-sm text-muted">{t("chooseSplit", lang)}</p>
        ) : (
          <ul className="flex flex-col">
            {listed.map((share) => {
              const isMe = share.participantId === me.id;
              // Shares always belong to session participants; "?" only covers a stale view.
              const participant: Participant = byId.get(share.participantId) ?? {
                id: share.participantId,
                sessionId: view.session.id,
                displayName: "?",
              };
              return (
                <ShareRow
                  key={share.id}
                  share={share}
                  participant={participant}
                  isMe={isMe}
                  itemsLabel={share.method === "byItem" ? dishNames(order, share.participantId, itemsById, lang) : ""}
                  lang={lang}
                  onPay={isMe ? undefined : () => void pay(share)}
                  payDisabled={paying || splitting}
                />
              );
            })}
          </ul>
        )}
      </Card>

      {myShare && myShare.paidAt === null ? (
        <Button
          variant="primary"
          size="lg"
          className="mt-auto w-full font-extrabold"
          disabled={paying || splitting}
          aria-busy={paying}
          onClick={() => void pay(myShare)}
        >
          {tf("payMyShareAmount", lang, { amount: formatRM(myShare.amountSen) })}
        </Button>
      ) : unpaid > 0 ? (
        <p role="status" className="mt-auto rounded-xl bg-surface px-4 py-3 text-center text-sm font-bold">
          {tf("waitingForOthers", lang, { n: unpaid })}
        </p>
      ) : null}

      {sheet ? (
        <MockPaySheet
          amountSen={sheet.amountSen}
          lang={lang}
          onConfirm={() => confirmMock(sheet)}
          onCancel={() => setSheet(null)}
        />
      ) : null}
    </Screen>
  );
}

function Screen({ lang, children }: { lang: Lang; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col gap-4 px-5 pt-1 pb-6">
      <h1 className="text-[22px] leading-tight font-extrabold">{t("navBill", lang)}</h1>
      {children}
    </div>
  );
}

/** "Nasi Lemak Ayam, Teh Tarik": the dishes one person added to the order. */
function dishNames(order: Order, participantId: string, itemsById: Map<string, Item>, lang: Lang): string {
  const names = order.items
    .filter((i) => i.participantId === participantId)
    .map((i) => itemsById.get(i.itemId))
    .filter((i): i is Item => i !== undefined)
    .map((i) => itemName(i, lang));
  return [...new Set(names)].join(", ");
}

function SegmentButton({
  pressed,
  disabled,
  onClick,
  children,
}: {
  pressed: boolean;
  disabled: boolean;
  onClick(): void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "min-h-11 flex-1 rounded-[10px] px-1 text-xs font-bold transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-60",
        pressed ? "bg-ink text-white" : "bg-chip text-ink",
        focusRing,
      )}
    >
      {children}
    </button>
  );
}

interface PayerPickerProps {
  participants: Participant[];
  meId: string;
  payerId: string | null;
  lang: Lang;
  disabled: boolean;
  onPick(participantId: string): void;
}

/** Who pays the whole bill under "One pays". Defaults to me (set when One pays is chosen). */
function PayerPicker({ participants, meId, payerId, lang, disabled, onPick }: PayerPickerProps) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="mb-3 flex flex-col gap-1.5">
      <p id={labelId} className="text-xs font-bold text-muted">
        {t("whoPays", lang)}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {participants.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={p.id === payerId}
            disabled={disabled}
            onClick={() => {
              if (p.id !== payerId) onPick(p.id);
            }}
            className={cx(
              "min-h-11 rounded-full border-[1.5px] px-4 text-sm font-bold disabled:opacity-60",
              p.id === payerId ? "border-ink bg-brand" : "border-line bg-bg",
              focusRing,
            )}
          >
            {p.id === meId ? t("you", lang) : p.displayName}
          </button>
        ))}
      </div>
    </div>
  );
}
