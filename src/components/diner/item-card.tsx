"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Price } from "@/components/ui/price";
import { Tag } from "@/components/ui/tag";
import type { Item } from "@/domain/types";
import { allergenLabel, spiceLabel, t, tf, type Lang } from "@/i18n/dict";
import { QtyStepper } from "./qty-stepper";

export interface ItemCardProps {
  item: Item;
  lang: Lang;
  /** My quantity of this dish in the table cart. */
  qty: number;
  onChange(qty: number): void;
  /** The menu assistant picked it: a "Match" tag beside the name, also in the card's description. */
  match?: boolean;
}

/** Name in the diner's language. */
export function itemName(item: Pick<Item, "nameEn" | "nameBm">, lang: Lang): string {
  return lang === "bm" ? item.nameBm : item.nameEn;
}

const tints = ["bg-brand-100", "bg-brand-50", "bg-chip"];

/**
 * One dish: picture, name, dietary tags, price and Add / − n +. Sold out stays visible but disabled.
 * A menu-assistant match carries a "Match" text tag, so matching never relies on colour.
 */
export function ItemCard({ item, lang, qty, onChange, match = false }: ItemCardProps) {
  const nameId = useId();
  const matchId = useId();
  const name = itemName(item, lang);
  const soldOut = !item.available;
  // A stable placeholder tint per dish until menu photos exist.
  const tint = tints[[...item.id].reduce((n, c) => n + c.charCodeAt(0), 0) % tints.length];

  return (
    <article
      aria-labelledby={nameId}
      aria-describedby={match ? matchId : undefined}
      className={cx(
        "flex gap-3 rounded-2xl border-[1.5px] bg-bg p-2.5",
        qty > 0 ? "border-brand" : "border-chip",
      )}
    >
      <div
        aria-hidden
        className={cx("size-18 flex-none rounded-xl bg-cover bg-center", tint, soldOut && "opacity-50")}
        style={item.imageUrl ? { backgroundImage: `url(${JSON.stringify(item.imageUrl)})` } : undefined}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <h2 id={nameId} className={cx("text-[15px] leading-snug font-bold", soldOut && "text-muted")}>
            {name}
          </h2>
          {match ? (
            <Tag id={matchId} tone="brand" className="flex-none font-bold">
              {t("matchBadge", lang)}
            </Tag>
          ) : null}
        </div>
        <p className="line-clamp-2 text-xs text-muted">{lang === "bm" ? item.descBm : item.descEn}</p>
        <div className="flex flex-wrap gap-1">
          {soldOut ? <Tag tone="danger">{t("soldOut", lang)}</Tag> : null}
          {item.halal ? <Tag>{t("halal", lang)}</Tag> : null}
          {item.spiceLevel > 0 ? <Tag>{spiceLabel(item.spiceLevel as 1 | 2 | 3, lang)}</Tag> : null}
          {item.allergens.map((a) => (
            <Tag key={a}>{allergenLabel(a, lang)}</Tag>
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <Price sen={item.priceSen} className="text-sm font-extrabold" />
          {qty > 0 ? (
            // Sold out with a line already: only "−" stays usable.
            <QtyStepper qty={qty} label={name} onChange={onChange} max={soldOut ? qty : undefined} />
          ) : (
            <Button
              variant="dark"
              aria-label={tf("addItem", lang, { item: name })}
              disabled={soldOut}
              onClick={() => onChange(1)}
              className="min-w-16"
            >
              {t("add", lang)}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
