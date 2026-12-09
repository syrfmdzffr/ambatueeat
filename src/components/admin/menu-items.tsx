"use client";
// Admin: the menu's dishes. Filters (text, category, show archived), a sold-out switch per dish,
// and safe deletes: a dish any order names is archived (kept for history), an unused one removed.
// One <table>: a table on lg, stacked cards below it (CSS only, so nothing renders twice).
import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cx } from "@/components/ui/cx";
import { Price } from "@/components/ui/price";
import { Tag } from "@/components/ui/tag";
import type { Category, Item, Lang } from "@/domain/types";
import { allergenLabel, spiceLabel, t, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { ConfirmDialog } from "./confirm-dialog";
import { controlClass, Switch } from "./form";
import { adminErrorText, useAdminAction, useAdminData } from "./use-admin-data";

/** Lowercase, accents stripped. */
function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Every word of `query` in the EN or BM name. */
function matchesQuery(item: Item, query: string): boolean {
  const words = fold(query.trim()).split(/\s+/).filter(Boolean);
  const hay = fold(`${item.nameEn} ${item.nameBm}`);
  return words.every((w) => hay.includes(w));
}

/** A category's name in both languages, the current one first ("Drinks · Minuman"). */
export function categoryName(c: Category, lang: Lang): string {
  const [first, second] = lang === "bm" ? [c.nameBm, c.nameEn] : [c.nameEn, c.nameBm];
  return first === second ? first : `${first} · ${second}`;
}

/** Categories by sortOrder, then name. */
export function sortCategories(categories: Category[]): Category[] {
  return [...categories].sort((a, b) => a.sortOrder - b.sortOrder || a.nameEn.localeCompare(b.nameEn));
}

/** Two-line name: the current language, the other one under it when it differs. */
export function BilingualName({ en, bm, lang, strong }: { en: string; bm: string; lang: Lang; strong?: boolean }) {
  const [first, second] = lang === "bm" ? [bm, en] : [en, bm];
  return (
    <span className="flex flex-col">
      <span className={cx(strong && "font-bold")}>{first}</span>
      {second !== first ? <span className="text-xs text-muted">{second}</span> : null}
    </span>
  );
}

interface MenuData {
  items: Item[];
  categories: Category[];
}

/** /admin/menu: reads ?q (inside the page's <Suspense>) and hands it to MenuItems. */
export function MenuItemsPage() {
  const q = useSearchParams().get("q") ?? "";
  // A new ?q (from the top bar search) starts the filters again.
  return <MenuItems key={q} query={q} />;
}

const cell = "px-3 py-2 align-middle max-lg:p-0";

export function MenuItems({ query = "" }: { query?: string }) {
  const [lang] = useLang();
  const { data, error, reload } = useAdminData<MenuData>(
    async (store) => {
      const [items, categories] = await Promise.all([store.listItems(), store.listCategories()]);
      return { items, categories };
    },
    { refreshOn: (e) => e.type === "catalog.changed" && e.kind === "menu" },
  );
  const [q, setQ] = useState(query);
  const [categoryId, setCategoryId] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [status, setStatus] = useState("");
  const [deleting, setDeleting] = useState<Item | null>(null);
  const toggle = useAdminAction();
  const remove = useAdminAction();
  const searchId = useId();
  const categoryFieldId = useId();

  const categories = useMemo(() => sortCategories(data?.categories ?? []), [data]);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const rows = useMemo(() => {
    if (!data) return [];
    const rank = new Map(categories.map((c, i) => [c.id, i]));
    return data.items
      .filter((i) => (showArchived || !i.archived) && (!categoryId || i.categoryId === categoryId) && matchesQuery(i, q))
      .map((item, index) => ({ item, index }))
      .sort((a, b) => (rank.get(a.item.categoryId) ?? 99) - (rank.get(b.item.categoryId) ?? 99) || a.index - b.index)
      .map((r) => r.item);
  }, [data, categories, showArchived, categoryId, q]);

  const name = (i: Item) => (lang === "bm" ? i.nameBm : i.nameEn);

  async function setAvailable(item: Item, available: boolean) {
    const r = await toggle.run((s) => s.setItemAvailable(item.id, available));
    if (r.ok || r.error !== "busy") await reload();
  }

  async function confirmDelete(item: Item) {
    const r = await remove.run((s) => s.deleteItem(item.id));
    if (!r.ok) {
      if (r.error === "NOT_FOUND") await reload();
      return;
    }
    setDeleting(null);
    setStatus(t(r.value.archived ? "itemArchived" : "itemDeleted", lang));
    await reload();
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-tight font-extrabold">{t("navMenuItems", lang)}</h1>
        <Link href="/admin/menu/new" className={buttonClass({ variant: "primary" })}>
          <Plus aria-hidden size={18} />
          {t("newItem", lang)}
        </Link>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-1.5">
          <label htmlFor={searchId} className="text-sm font-bold">
            {t("searchPlaceholder", lang)}
          </label>
          <input id={searchId} type="search" value={q} onChange={(e) => setQ(e.target.value)} className={controlClass} />
        </div>
        <div className="flex min-w-48 flex-col gap-1.5">
          <label htmlFor={categoryFieldId} className="text-sm font-bold">
            {t("filterCategory", lang)}
          </label>
          <select
            id={categoryFieldId}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={controlClass}
          >
            <option value="">{t("allCategories", lang)}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {categoryName(c, lang)}
              </option>
            ))}
          </select>
        </div>
        <label className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            className="size-4 accent-ink"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          {t("showArchived", lang)}
        </label>
      </div>

      <p role="status" className="-my-2.5 text-sm font-semibold">
        {status}
      </p>
      {toggle.error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
          {adminErrorText(toggle.error, lang)}
        </p>
      ) : null}

      {error ? (
        <Card className="flex flex-col items-start gap-3 p-5">
          <p role="alert" className="font-semibold">
            {error === "denied" ? t("errForbidden", lang) : t("loadFailed", lang)}
          </p>
          {error === "failed" ? (
            <Button variant="outline" onClick={() => void reload()}>
              {t("retry", lang)}
            </Button>
          ) : null}
        </Card>
      ) : !data ? (
        <div aria-busy="true" className="h-64 animate-pulse rounded-2xl bg-bg" />
      ) : (
        <Card className="max-lg:border-0 max-lg:bg-transparent">
          <table className="w-full border-collapse text-sm max-lg:block">
            <thead className="border-b border-line text-left text-xs text-muted uppercase max-lg:sr-only">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colName", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colCategory", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colPrice", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colTags", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colAvailable", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  <span className="sr-only">{t("colActions", lang)}</span>
                </th>
              </tr>
            </thead>
            <tbody className="max-lg:flex max-lg:flex-col max-lg:gap-3">
              {rows.map((item) => {
                const category = byId.get(item.categoryId);
                return (
                  <tr
                    key={item.id}
                    className={cx(
                      "border-b border-line last:border-b-0",
                      "max-lg:grid max-lg:grid-cols-[1fr_auto] max-lg:gap-x-3 max-lg:gap-y-2 max-lg:rounded-2xl max-lg:border max-lg:bg-bg max-lg:p-4",
                      item.archived && "text-muted",
                    )}
                  >
                    <td className={cell}>
                      <BilingualName en={item.nameEn} bm={item.nameBm} lang={lang} strong />
                    </td>
                    <td className={cx(cell, "max-lg:col-start-1")}>
                      {category ? <BilingualName en={category.nameEn} bm={category.nameBm} lang={lang} /> : null}
                    </td>
                    <td className={cx(cell, "max-lg:col-start-2 max-lg:row-start-1 max-lg:text-right")}>
                      <Price sen={item.priceSen} />
                    </td>
                    <td className={cx(cell, "max-lg:col-span-2")}>
                      <span className="flex flex-wrap gap-1">
                        {item.archived ? <Tag tone="danger">{t("archived", lang)}</Tag> : null}
                        {item.halal ? <Tag tone="brand">{t("halal", lang)}</Tag> : null}
                        {item.spiceLevel > 0 ? (
                          <Tag>{spiceLabel(item.spiceLevel as 1 | 2 | 3, lang)}</Tag>
                        ) : null}
                        {item.allergens.map((a) => (
                          <Tag key={a}>{allergenLabel(a, lang)}</Tag>
                        ))}
                      </span>
                    </td>
                    <td className={cx(cell, "max-lg:col-start-1")}>
                      {item.archived ? null : (
                        <Switch
                          label={tf("availableFor", lang, { name: name(item) })}
                          checked={item.available}
                          onChange={(v) => void setAvailable(item, v)}
                          disabled={toggle.busy}
                          onText={t("available", lang)}
                          offText={t("soldOut", lang)}
                        />
                      )}
                    </td>
                    <td className={cx(cell, "max-lg:col-start-2 max-lg:self-center")}>
                      {item.archived ? null : (
                        <span className="flex justify-end gap-1">
                          <Link
                            href={`/admin/menu/${encodeURIComponent(item.id)}`}
                            aria-label={tf("editNamed", lang, { name: name(item) })}
                            className={buttonClass({ variant: "ghost", className: "min-w-11 px-0" })}
                          >
                            <Pencil aria-hidden size={18} />
                          </Link>
                          <Button
                            variant="ghost"
                            className="min-w-11 px-0"
                            aria-label={tf("deleteNamed", lang, { name: name(item) })}
                            onClick={() => {
                              remove.clearError();
                              setDeleting(item);
                            }}
                          >
                            <Trash2 aria-hidden size={18} />
                          </Button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 ? <p className="p-5 text-sm text-muted">{t("noDishesMatch", lang)}</p> : null}
        </Card>
      )}

      {deleting ? (
        <ConfirmDialog
          title={tf("confirmDelete", lang, { name: name(deleting) })}
          body={t("deleteItemBody", lang)}
          confirmLabel={t("delete", lang)}
          danger
          error={remove.error ? adminErrorText(remove.error, lang) : null}
          onConfirm={() => confirmDelete(deleting)}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}
