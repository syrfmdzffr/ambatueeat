import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Price } from "@/components/ui/price";
import type { Item } from "@/domain/types";
import { t, tf, type Lang } from "@/i18n/dict";
import { itemName } from "./item-card";

export interface PairHintProps {
  suggestions: Item[];
  lang: Lang;
  onAdd(itemId: string): void;
}

/** "Often ordered with": one-tap adds. Nothing at all when there are no suggestions. */
export function PairHint({ suggestions, lang, onAdd }: PairHintProps) {
  if (suggestions.length === 0) return null;
  return (
    <div className="rounded-2xl bg-brand-50 p-3">
      <p className="pb-2 text-xs font-bold">{t("oftenOrderedWith", lang)}</p>
      <ul className="flex flex-col gap-2">
        {suggestions.map((item) => {
          const name = itemName(item, lang);
          return (
            <li key={item.id} className="flex items-center justify-between gap-3">
              <span className="min-w-0 text-sm font-semibold">
                {name} · <Price sen={item.priceSen} className="font-bold" />
              </span>
              <Button
                variant="dark"
                aria-label={tf("addItem", lang, { item: name })}
                disabled={!item.available}
                onClick={() => onAdd(item.id)}
              >
                <Plus aria-hidden size={16} />
                {t("add", lang)}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
