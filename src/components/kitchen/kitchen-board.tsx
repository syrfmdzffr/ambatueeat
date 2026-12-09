"use client";
// The kitchen display: every paid order in New, Cooking and Ready to serve, with timers and one
// button per ticket that moves the order on. Data comes only from useStore()/useBus(), through
// useKitchenOrders. Time and sound are injectable, so tests control both. Embeddable: it fills
// its parent and uses no fixed positioning or document title.
import { RotateCcw, X } from "lucide-react";
import { useCallback, useState } from "react";
import { CancelOrderDialog } from "./cancel-order-dialog";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { KITCHEN_COLUMNS, kitchenColumns, type KitchenFilter } from "@/domain/kitchen";
import type { DiningTable, Order } from "@/domain/types";
import { t, tableLabel, tf, type Lang } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { KitchenColumn } from "./kitchen-column";
import { KitchenHeader } from "./kitchen-header";
import { OrderTicket } from "./order-ticket";
import { createAudioChime, useSoundPref, type Chime } from "./sound";
import { useKitchenActions } from "./use-kitchen-actions";
import { useKitchenOrders } from "./use-kitchen-orders";
import { useKitchenStats } from "./use-kitchen-stats";
import { useNewOrderChime } from "./use-new-order-chime";
import { useNow } from "./use-now";

export interface KitchenBoardProps {
  /** The clock. Read only in effects and the ticker, never during render. */
  now?: () => Date;
  chime?: Chime;
  tickMs?: number;
  className?: string;
}

const systemNow = () => new Date();

function nameOf(order: Order, tables: DiningTable[], lang: Lang): string {
  const table = tables.find((tb) => tb.id === order.tableId);
  return table ? tableLabel(table, lang) : order.tableId;
}

export function KitchenBoard({ now = systemNow, chime: chimeProp, tickMs = 1000, className }: KitchenBoardProps) {
  const [lang] = useLang();
  const [soundOn, setSoundOn] = useSoundPref();
  const [filter, setFilter] = useState<KitchenFilter>("today");
  // Made once; createAudioChime touches no Audio until the first play or prime.
  const [chime] = useState(() => chimeProp ?? createAudioChime());
  const sound = useNewOrderChime(chime, soundOn);
  const [announcement, setAnnouncement] = useState("");
  const [cancelling, setCancelling] = useState<Order | null>(null);
  // A ticket moved from the keyboard is re-mounted in its new column; its button takes focus back.
  const [focusId, setFocusId] = useState<string | null>(null);
  const clearFocusId = useCallback(() => setFocusId(null), []);
  const { data, error, refresh } = useKitchenOrders({
    // One chime per refresh, however many orders arrived in it; the live region names them all.
    onArrive(orders) {
      sound.ring();
      const tables = data?.tables ?? [];
      setAnnouncement(
        orders
          .map((o) => tf("newOrderAnnounce", lang, { id: o.id, table: nameOf(o, tables, lang) }))
          .join(". "),
      );
    },
  });
  const actions = useKitchenActions(refresh);
  const stats = useKitchenStats();
  const current = useNow(now, tickMs);

  const columns = data && current ? kitchenColumns(data.orders, filter, current) : null;
  const active = columns ? KITCHEN_COLUMNS.reduce((n, c) => n + columns[c].length, 0) : 0;

  return (
    <div className={cx("flex h-full min-h-0 flex-col bg-bg text-ink", className)}>
      <KitchenHeader
        lang={lang}
        active={active}
        filter={filter}
        onFilter={setFilter}
        soundOn={soundOn}
        onToggleSound={() => {
          // Turning sound on is a user gesture: use it to unlock audio too.
          if (!soundOn) sound.unblock();
          setSoundOn(!soundOn);
        }}
        soundBlocked={sound.blocked}
        onUnblockSound={sound.unblock}
        avgPrepTodaySec={stats?.avgPrepSecToday ?? null}
      />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {actions.error ? (
        <div
          role="alert"
          className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-2 text-sm font-semibold text-red-800 sm:mx-6"
        >
          {t("genericError", lang)}
          <Button variant="ghost" onClick={actions.dismissError} aria-label={t("dismiss", lang)}>
            <X aria-hidden size={18} />
          </Button>
        </div>
      ) : null}
      {error && data ? (
        // A refresh failed: keep showing the last good board, with a way to retry.
        <div
          role="alert"
          className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-2 text-sm font-semibold text-red-800 sm:mx-6"
        >
          {t("genericError", lang)}
          <Button variant="ghost" onClick={() => void refresh()}>
            <RotateCcw aria-hidden size={18} />
            {t("retry", lang)}
          </Button>
        </div>
      ) : null}
      {error && !data ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <p role="alert" className="font-semibold">
            {t("genericError", lang)}
          </p>
          <Button variant="dark" onClick={() => void refresh()}>
            <RotateCcw aria-hidden size={18} />
            {t("retry", lang)}
          </Button>
        </div>
      ) : !data || !columns || !current ? (
        <div className="flex flex-1 items-center justify-center" aria-busy="true">
          <span
            aria-hidden
            className="size-8 animate-spin rounded-full border-[3px] border-line border-t-brand motion-reduce:animate-none"
          />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 auto-rows-min gap-4 overflow-y-auto p-4 sm:px-6 lg:auto-rows-auto lg:grid-cols-3 lg:overflow-hidden">
          {KITCHEN_COLUMNS.map((column) => (
            <KitchenColumn key={column} column={column} count={columns[column].length} lang={lang}>
              {columns[column].map((order) => (
                <OrderTicket
                  key={order.id}
                  order={order}
                  column={column}
                  tableName={nameOf(order, data.tables, lang)}
                  items={data.items}
                  now={current}
                  lang={lang}
                  busy={actions.pending.has(order.id)}
                  onAdvance={(viaKeyboard) =>
                    void actions.advance(order).then(() => {
                      if (viaKeyboard) setFocusId(order.id);
                    })
                  }
                  focusAction={focusId === order.id}
                  onFocused={clearFocusId}
                  onCancel={column === "New" ? () => setCancelling(order) : undefined}
                />
              ))}
            </KitchenColumn>
          ))}
        </div>
      )}
      {cancelling && data ? (
        <CancelOrderDialog
          order={cancelling}
          tableName={nameOf(cancelling, data.tables, lang)}
          lang={lang}
          onConfirm={async () => {
            await actions.cancel(cancelling);
            setCancelling(null);
          }}
          onKeep={() => setCancelling(null)}
        />
      ) : null}
    </div>
  );
}
