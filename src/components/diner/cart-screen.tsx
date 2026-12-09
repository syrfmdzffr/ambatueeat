"use client";
// The table's shared cart: everyone's lines grouped by who added them ("You" first), my own
// quantities and remarks, a voucher, the totals and Place order. Checkout creates the order,
// splits it by item, and goes to the bill.
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { cx, focusRing } from "@/components/ui/cx";
import { Price } from "@/components/ui/price";
import { Tag } from "@/components/ui/tag";
import { isStoreError } from "@/data/store";
import { MAX_REMARKS } from "@/domain/limits";
import { formatRM } from "@/domain/money";
import { calcTotals } from "@/domain/pricing";
import { isPromoUsable } from "@/domain/promo";
import type { CartLine, Item, Participant, Promotion } from "@/domain/types";
import { t, tf, type Lang } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { useDiner } from "./diner-context";
import { itemName } from "./item-card";
import { NoticeBanner } from "./notice-banner";
import { PairHint } from "./pair-hint";
import { QtyStepper } from "./qty-stepper";
import { TotalsTable } from "./totals-table";
import { useMyLines } from "./use-my-lines";
import { usePairSuggestions } from "./use-pair-suggestions";

const inputClass = cx(
  "min-h-11 w-full rounded-xl border-[1.5px] border-line bg-bg px-3 text-base focus:border-ink",
  focusRing,
);

export function CartScreen() {
  const { view, me, items, tableToken, run, refresh } = useDiner();
  const [lang] = useLang();
  const router = useRouter();
  const { qtyOf, setLine, notice, setNotice } = useMyLines();
  const [promo, setPromo] = useState<Promotion | null>(null);
  const [voucherInvalid, setVoucherInvalid] = useState(false);
  const [placing, setPlacing] = useState(false);
  /** Set synchronously, so a second tap before the re-render is ignored. */
  const placingRef = useRef(false);

  const itemsById = new Map(items.map((i) => [i.id, i]));
  const lines = view.lines.filter((l) => itemsById.has(l.itemId));
  const groups = [me, ...view.participants.filter((p) => p.id !== me.id)]
    .map((p) => ({ participant: p, lines: lines.filter((l) => l.participantId === p.id) }))
    .filter((g) => g.lines.length > 0);
  const hasSoldOut = lines.some((l) => !itemsById.get(l.itemId)!.available);
  const totals = calcTotals(
    lines.map((l) => ({ qty: l.qty, unitPriceSen: itemsById.get(l.itemId)!.priceSen })),
    promo?.percent ?? null,
  );
  const suggestions = usePairSuggestions(lines.map((l) => l.itemId), items);
  const billHref = `/t/${tableToken}/bill`;

  async function placeOrder() {
    if (placingRef.current) return;
    placingRef.current = true;
    setPlacing(true);
    setNotice(null);
    let order;
    try {
      order = await run((s) => s.createOrder(view.session.id, promo?.code));
    } catch (err) {
      placingRef.current = false;
      setPlacing(false);
      await checkoutFailed(err);
      return;
    }
    try {
      await run((s) => s.setBillShares(order.id, "byItem"));
    } catch (err) {
      // The order exists; the bill screen offers the split again.
      console.error("[diner] setBillShares failed", err);
    }
    await refresh().catch(() => undefined);
    router.push(billHref);
  }

  async function checkoutFailed(err: unknown) {
    if (isStoreError(err, "SESSION_CLOSED")) return; // the shell shows the session-ended screen
    if (isStoreError(err, "EMPTY_CART")) {
      // Someone else at the table checked out first: their order is the bill, which says so
      // (this screen unmounts on the way there, so its own notice would never be seen).
      await refresh().catch(() => undefined);
      router.push(`${billHref}?notice=taken`);
      return;
    }
    if (isStoreError(err, "ITEM_UNAVAILABLE")) {
      try {
        const fresh = new Map((await run((s) => s.listItems())).map((i) => [i.id, i]));
        const gone = view.lines.find((l) => fresh.get(l.itemId)?.available === false);
        setNotice(gone ? { kind: "soldOut", itemId: gone.itemId } : { kind: "generic" });
      } catch {
        setNotice({ kind: "generic" });
      }
      await refresh().catch(() => undefined);
      return;
    }
    if (isStoreError(err, "PROMO_INVALID")) {
      setPromo(null);
      setVoucherInvalid(true);
      return;
    }
    setNotice({ kind: "generic" });
  }

  return (
    <div className="flex flex-1 flex-col gap-4 px-5 pt-1 pb-6">
      <h1 className="text-[22px] leading-tight font-extrabold">{t("cartTitle", lang)}</h1>

      <NoticeBanner notice={notice} items={items} lang={lang} />

      {groups.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface px-4 py-6 text-center text-sm text-muted">
          {t("cartEmpty", lang)}
        </p>
      ) : (
        groups.map(({ participant, lines: groupLines }) => (
          <ParticipantGroup
            key={participant.id}
            participant={participant}
            isMe={participant.id === me.id}
            lines={groupLines}
            itemsById={itemsById}
            lang={lang}
            qtyOf={qtyOf}
            setLine={setLine}
          />
        ))
      )}

      <PairHint
        suggestions={suggestions}
        lang={lang}
        onAdd={(itemId) => void setLine(itemId, qtyOf(itemId) + 1)}
      />

      <Voucher
        lang={lang}
        promo={promo}
        onApplied={setPromo}
        invalid={voucherInvalid}
        setInvalid={setVoucherInvalid}
        findPromo={(code) => run((s) => s.findPromo(code))}
      />

      <TotalsTable totals={totals} lang={lang} promoCode={promo?.code} />

      <Button
        variant="primary"
        size="lg"
        className="w-full font-extrabold"
        disabled={placing || lines.length === 0 || hasSoldOut}
        aria-busy={placing}
        onClick={() => void placeOrder()}
      >
        {tf("placeOrder", lang, { total: formatRM(totals.totalSen) })}
      </Button>
    </div>
  );
}

interface GroupProps {
  participant: Participant;
  isMe: boolean;
  lines: CartLine[];
  itemsById: Map<string, Item>;
  lang: Lang;
  qtyOf(itemId: string): number;
  setLine(itemId: string, qty: number, remarks?: string): Promise<void>;
}

/** One diner's lines. Mine can be changed; everyone else's are read-only. */
function ParticipantGroup({ participant, isMe, lines, itemsById, lang, qtyOf, setLine }: GroupProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-sm font-extrabold">
        {isMe ? t("you", lang) : participant.displayName}
      </h2>
      <ul className="flex flex-col gap-2">
        {lines.map((line) => {
          const item = itemsById.get(line.itemId)!;
          return (
            <li key={line.itemId} className="rounded-2xl border border-line bg-bg p-3">
              {isMe ? (
                <MyLine
                  // A new saved remark (from another tab) resets the field.
                  key={line.remarks}
                  line={line}
                  item={item}
                  lang={lang}
                  qty={qtyOf(line.itemId)}
                  setLine={setLine}
                />
              ) : (
                <OtherLine line={line} item={item} lang={lang} />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LineHeader({ item, lang, qty }: { item: Item; lang: Lang; qty: number }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <span className={cx("text-[15px] font-bold", !item.available && "text-muted")}>{itemName(item, lang)}</span>
        {!item.available ? (
          <span>
            <Tag tone="danger">{t("soldOut", lang)}</Tag>
          </span>
        ) : null}
      </div>
      <Price sen={qty * item.priceSen} className="text-sm" />
    </div>
  );
}

function OtherLine({ line, item, lang }: { line: CartLine; item: Item; lang: Lang }) {
  return (
    <div className="flex flex-col gap-1">
      <LineHeader item={item} lang={lang} qty={line.qty} />
      <p className="text-sm font-semibold tabular-nums">× {line.qty}</p>
      {line.remarks ? <p className="text-sm text-muted">{line.remarks}</p> : null}
    </div>
  );
}

interface MyLineProps {
  line: CartLine;
  item: Item;
  lang: Lang;
  qty: number;
  setLine(itemId: string, qty: number, remarks?: string): Promise<void>;
}

function MyLine({ line, item, lang, qty, setLine }: MyLineProps) {
  const [remarks, setRemarks] = useState(line.remarks);
  const inputId = useId();
  const name = itemName(item, lang);

  function saveRemarks() {
    if (remarks === line.remarks || qty === 0) return;
    void setLine(line.itemId, qty, remarks);
  }

  return (
    <div className="flex flex-col gap-2">
      <LineHeader item={item} lang={lang} qty={qty} />
      <div className="flex items-center gap-2">
        <QtyStepper
          qty={qty}
          label={name}
          onChange={(n) => void setLine(line.itemId, n)}
          max={item.available ? undefined : qty}
        />
        <label htmlFor={inputId} className="sr-only">
          {tf("remarksFor", lang, { item: name })}
        </label>
        <input
          id={inputId}
          value={remarks}
          maxLength={MAX_REMARKS}
          placeholder={t("remarksPlaceholder", lang)}
          onChange={(e) => setRemarks(e.target.value)}
          onBlur={saveRemarks}
          className={cx(inputClass, "text-sm")}
        />
      </div>
    </div>
  );
}

interface VoucherProps {
  lang: Lang;
  promo: Promotion | null;
  onApplied(promo: Promotion | null): void;
  findPromo(code: string): Promise<Promotion | null>;
  /** Shows promoInvalid; checkout also sets it when the server refuses the voucher. */
  invalid: boolean;
  setInvalid(invalid: boolean): void;
}

function Voucher({ lang, promo, onApplied, findPromo, invalid, setInvalid }: VoucherProps) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  const messageId = useId();

  async function apply(e: FormEvent) {
    e.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    try {
      const found = await findPromo(code);
      const usable = isPromoUsable(found, new Date());
      onApplied(usable ? found : null);
      setInvalid(!usable);
    } catch {
      onApplied(null);
      setInvalid(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={apply} noValidate className="flex flex-col gap-2">
      <label htmlFor={inputId} className="text-sm font-bold">
        {t("voucher", lang)}
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoCapitalize="characters"
          autoComplete="off"
          aria-invalid={invalid}
          aria-describedby={invalid || promo ? messageId : undefined}
          className={cx(inputClass, invalid && "border-red-700")}
        />
        <Button type="submit" variant="dark" disabled={busy}>
          {t("applyVoucher", lang)}
        </Button>
      </div>
      {invalid ? (
        <p id={messageId} role="alert" className="text-sm font-semibold text-red-800">
          {t("promoInvalid", lang)}
        </p>
      ) : promo ? (
        <p id={messageId} role="status" className="text-sm font-semibold">
          {tf("promoApplied", lang, { code: promo.code, percent: promo.percent })}
        </p>
      ) : null}
    </form>
  );
}
