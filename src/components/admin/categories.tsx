"use client";
// Admin: the menu's categories, in sort order, with how many dishes each holds (archived ones
// counted apart, since they still block a delete). Add and edit in an EditDialog; a category with
// any dish cannot be deleted (IN_USE), and the dialog says to move or delete the dishes first.
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cx } from "@/components/ui/cx";
import { checkCategory, type CategoryInput, type FieldErrors } from "@/domain/admin-input";
import type { Category, Item } from "@/domain/types";
import { dishCount, t, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { ConfirmDialog } from "./confirm-dialog";
import { EditDialog, NumberField, TextField, useFocusFirstInvalid } from "./form";
import { BilingualName, sortCategories } from "./menu-items";
import { adminErrorText, useAdminAction, useAdminData } from "./use-admin-data";

interface CategoryDraft {
  nameEn: string;
  nameBm: string;
  sortOrder: string;
}

function draftToInput(d: CategoryDraft): { input: CategoryInput } | { errors: FieldErrors<CategoryInput> } {
  const sort = d.sortOrder.trim();
  const checked = checkCategory({
    nameEn: d.nameEn,
    nameBm: d.nameBm,
    sortOrder: /^\d{1,4}$/.test(sort) ? Number(sort) : NaN,
  });
  return checked.ok ? { input: checked.value } : { errors: checked.errors };
}

interface CategoriesData {
  categories: Category[];
  items: Item[];
}

type Editing = { category: Category | null; draft: CategoryDraft };

const cell = "px-3 py-2.5 align-middle";

export function Categories() {
  const [lang] = useLang();
  const { data, error, reload } = useAdminData<CategoriesData>(
    async (store) => {
      const [categories, items] = await Promise.all([store.listCategories(), store.listItems()]);
      return { categories, items };
    },
    { refreshOn: (e) => e.type === "catalog.changed" && e.kind === "menu" },
  );
  const [editing, setEditing] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<FieldErrors<CategoryInput>>({});
  const [deleting, setDeleting] = useState<Category | null>(null);
  const save = useAdminAction();
  const remove = useAdminAction();
  const dialogBody = useRef<HTMLDivElement>(null);
  const focusInvalid = useFocusFirstInvalid(dialogBody);

  const rows = useMemo(() => {
    if (!data) return [];
    return sortCategories(data.categories).map((c) => {
      const inIt = data.items.filter((i) => i.categoryId === c.id);
      return { category: c, active: inIt.filter((i) => !i.archived).length, archived: inIt.filter((i) => i.archived).length };
    });
  }, [data]);

  const name = (c: Category) => (lang === "bm" ? c.nameBm : c.nameEn);

  function openEditor(category: Category | null) {
    const nextSort = Math.min(999, Math.max(0, ...(data?.categories ?? []).map((c) => c.sortOrder)) + 1);
    setErrors({});
    save.clearError();
    setEditing({
      category,
      draft: category
        ? { nameEn: category.nameEn, nameBm: category.nameBm, sortOrder: String(category.sortOrder) }
        : { nameEn: "", nameBm: "", sortOrder: String(nextSort) },
    });
  }

  async function submit() {
    if (!editing) return;
    const parsed = draftToInput(editing.draft);
    if ("errors" in parsed) {
      setErrors(parsed.errors);
      focusInvalid();
      return;
    }
    setErrors({});
    const id = editing.category?.id;
    const r = await save.run((s) => (id ? s.updateCategory(id, parsed.input) : s.createCategory(parsed.input)));
    if (r.ok) {
      setEditing(null);
      await reload();
    }
  }

  async function confirmDelete(category: Category) {
    const r = await remove.run((s) => s.deleteCategory(category.id));
    if (r.ok || r.error === "NOT_FOUND") {
      if (r.ok) setDeleting(null);
      await reload();
    }
  }

  const setDraft = (key: keyof CategoryDraft, value: string) =>
    setEditing((e) => (e ? { ...e, draft: { ...e.draft, [key]: value } } : e));
  const nameError = (field: "nameEn" | "nameBm") => (errors[field] ? t("errName", lang) : null);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-tight font-extrabold">{t("navCategories", lang)}</h1>
        <Button variant="primary" onClick={() => openEditor(null)}>
          <Plus aria-hidden size={18} />
          {t("addCategory", lang)}
        </Button>
      </div>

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
        <Card className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="border-b border-line text-left text-xs text-muted uppercase">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colName", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colSortOrder", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colDishes", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  <span className="sr-only">{t("colActions", lang)}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ category, active, archived }) => (
                <tr key={category.id} className="border-b border-line last:border-b-0">
                  <td className={cell}>
                    <BilingualName en={category.nameEn} bm={category.nameBm} lang={lang} strong />
                  </td>
                  <td className={cx(cell, "tabular-nums")}>{category.sortOrder}</td>
                  <td className={cell}>
                    <span className="flex flex-col">
                      <span>{dishCount(active, lang)}</span>
                      {archived > 0 ? (
                        <span className="text-xs text-muted">{tf("archivedCount", lang, { n: archived })}</span>
                      ) : null}
                    </span>
                  </td>
                  <td className={cell}>
                    <span className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        className="min-w-11 px-0"
                        aria-label={tf("editNamed", lang, { name: name(category) })}
                        onClick={() => openEditor(category)}
                      >
                        <Pencil aria-hidden size={18} />
                      </Button>
                      <Button
                        variant="ghost"
                        className="min-w-11 px-0"
                        aria-label={tf("deleteNamed", lang, { name: name(category) })}
                        onClick={() => {
                          remove.clearError();
                          setDeleting(category);
                        }}
                      >
                        <Trash2 aria-hidden size={18} />
                      </Button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 ? <p className="p-5 text-sm text-muted">{t("noCategories", lang)}</p> : null}
        </Card>
      )}

      {editing ? (
        <EditDialog
          title={t(editing.category ? "editCategory" : "addCategory", lang)}
          onSave={submit}
          onClose={() => setEditing(null)}
          error={save.error ? adminErrorText(save.error, lang) : null}
        >
          <div ref={dialogBody} className="flex flex-col gap-4">
            <TextField
              label={t("fieldNameEn", lang)}
              value={editing.draft.nameEn}
              onChange={(v) => setDraft("nameEn", v)}
              error={nameError("nameEn")}
            />
            <TextField
              label={t("fieldNameBm", lang)}
              value={editing.draft.nameBm}
              onChange={(v) => setDraft("nameBm", v)}
              error={nameError("nameBm")}
            />
            <NumberField
              label={t("fieldSortOrder", lang)}
              value={editing.draft.sortOrder}
              onChange={(v) => setDraft("sortOrder", v)}
              error={errors.sortOrder ? t("errSortOrder", lang) : null}
            />
          </div>
        </EditDialog>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={tf("confirmDelete", lang, { name: name(deleting) })}
          body={t("deleteCategoryBody", lang)}
          confirmLabel={t("delete", lang)}
          danger
          error={remove.error ? adminErrorText(remove.error, lang, { IN_USE: "errInUseCategory" }) : null}
          onConfirm={() => confirmDelete(deleting)}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}
