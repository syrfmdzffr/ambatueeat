"use client";
// Admin: add or edit one dish. The draft is all strings and flags as typed; draftToInput turns it
// into an ItemInput with the shared rules (src/domain/admin-input.ts), so the form refuses exactly
// what the stores refuse. Prices are typed in RM and parsed to sen without floats.
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ALLERGENS,
  checkItem,
  parseRinggit,
  ringgitInput,
  type FieldErrors,
  type InputIssue,
  type ItemInput,
} from "@/domain/admin-input";
import type { Category, Item, Lang } from "@/domain/types";
import { allergenLabel, t, type DictKey } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { useBreadcrumbExtra } from "./admin-top-bar";
import {
  CheckboxGroup,
  fieldErrorText,
  MoneyField,
  NumberField,
  RadioGroupField,
  SelectField,
  Switch,
  TextField,
  useFocusFirstInvalid,
} from "./form";
import { categoryName, sortCategories } from "./menu-items";
import { adminErrorText, useAdminAction, useAdminData } from "./use-admin-data";

export interface ItemDraft {
  categoryId: string;
  nameEn: string;
  nameBm: string;
  descEn: string;
  descBm: string;
  price: string;
  imageUrl: string;
  halal: boolean;
  spiceLevel: 0 | 1 | 2 | 3;
  allergens: string[];
  prepTargetMin: string;
  available: boolean;
}

/** The form's starting values: the item's, or a new dish in the first category. */
export function draftFromItem(item: Item | null, categories: Category[]): ItemDraft {
  if (!item) {
    return {
      categoryId: sortCategories(categories)[0]?.id ?? "",
      nameEn: "",
      nameBm: "",
      descEn: "",
      descBm: "",
      price: "",
      imageUrl: "",
      halal: true,
      spiceLevel: 0,
      allergens: [],
      prepTargetMin: "10",
      available: true,
    };
  }
  return {
    categoryId: item.categoryId,
    nameEn: item.nameEn,
    nameBm: item.nameBm,
    descEn: item.descEn,
    descBm: item.descBm,
    price: ringgitInput(item.priceSen),
    imageUrl: item.imageUrl ?? "",
    halal: item.halal,
    spiceLevel: item.spiceLevel,
    allergens: [...item.allergens],
    prepTargetMin: String(item.prepTargetMin),
    available: item.available,
  };
}

/** Price via parseRinggit (unparseable is priceSen 'format'), prep as a whole number, then checkItem. */
export function draftToInput(d: ItemDraft): { input: ItemInput } | { errors: FieldErrors<ItemInput> } {
  const priceSen = parseRinggit(d.price);
  const prep = d.prepTargetMin.trim();
  const checked = checkItem({
    categoryId: d.categoryId,
    nameEn: d.nameEn,
    nameBm: d.nameBm,
    descEn: d.descEn,
    descBm: d.descBm,
    priceSen: priceSen ?? 0,
    imageUrl: d.imageUrl,
    halal: d.halal,
    spiceLevel: d.spiceLevel,
    allergens: d.allergens,
    prepTargetMin: /^\d{1,4}$/.test(prep) ? Number(prep) : NaN,
    available: d.available,
  });
  const errors: FieldErrors<ItemInput> = checked.ok ? {} : { ...checked.errors };
  if (priceSen === null) errors.priceSen = "format";
  if (Object.keys(errors).length > 0) return { errors };
  return { input: (checked as { ok: true; value: ItemInput }).value };
}

/** Per-field wording; anything else gets the generic issue text. */
const FIELD_COPY: Partial<Record<keyof ItemInput, DictKey>> = {
  nameEn: "errName",
  nameBm: "errName",
  descEn: "errDesc",
  descBm: "errDesc",
  priceSen: "errPrice",
  prepTargetMin: "errPrep",
  imageUrl: "errImageUrl",
};

function errorFor(errors: FieldErrors<ItemInput>, field: keyof ItemInput, lang: Lang): string | null {
  const issue: InputIssue | undefined = errors[field];
  if (!issue) return null;
  const key = FIELD_COPY[field];
  return key ? t(key, lang) : fieldErrorText(issue, lang);
}

/** A preview only for a link the rules accept. */
function previewable(url: string): boolean {
  const text = url.trim();
  if (text.length === 0 || text.length > 500) return false;
  try {
    const u = new URL(text);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

const SPICE_KEYS: Record<0 | 1 | 2 | 3, DictKey> = { 0: "spice0", 1: "spice1", 2: "spice2", 3: "spice3" };

interface FormData {
  item: Item | null;
  categories: Category[];
}

export function ItemForm({ itemId }: { itemId: string | null }) {
  const [lang] = useLang();
  const { data, error, reload } = useAdminData<FormData>(async (store) => {
    const [items, categories] = await Promise.all([store.listItems(), store.listCategories()]);
    return { item: itemId ? (items.find((i) => i.id === itemId) ?? null) : null, categories };
  }, { deps: [itemId] });
  const item = data?.item ?? null;
  useBreadcrumbExtra(itemId === null ? t("newItem", lang) : item ? (lang === "bm" ? item.nameBm : item.nameEn) : null);

  const back = (
    <Link href="/admin/menu" className={buttonClass({ variant: "ghost", className: "self-start" })}>
      <ArrowLeft aria-hidden size={18} />
      {t("backToMenu", lang)}
    </Link>
  );

  let body;
  if (error) {
    body = (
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
    );
  } else if (!data) {
    body = <div aria-busy="true" className="h-96 animate-pulse rounded-2xl bg-bg" />;
  } else if (itemId !== null && !item) {
    body = <Card className="p-5 font-semibold">{t("itemNotFound", lang)}</Card>;
  } else if (item?.archived) {
    body = <Card className="p-5 font-semibold">{t("itemArchivedNotice", lang)}</Card>;
  } else {
    body = <ItemEditor itemId={itemId} initial={draftFromItem(item, data.categories)} categories={data.categories} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      {back}
      <h1 className="text-[28px] leading-tight font-extrabold">
        {itemId === null ? t("newItem", lang) : item ? (lang === "bm" ? item.nameBm : item.nameEn) : t("navMenuItems", lang)}
      </h1>
      {body}
    </div>
  );
}

function ItemEditor({ itemId, initial, categories }: { itemId: string | null; initial: ItemDraft; categories: Category[] }) {
  const [lang] = useLang();
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors<ItemInput>>({});
  const save = useAdminAction();
  const formRef = useRef<HTMLFormElement>(null);
  const focusInvalid = useFocusFirstInvalid(formRef);
  const set = <K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const err = (field: keyof ItemInput) => errorFor(errors, field, lang);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = draftToInput(draft);
    if ("errors" in parsed) {
      setErrors(parsed.errors);
      focusInvalid();
      return;
    }
    setErrors({});
    const r = await save.run((s) => (itemId ? s.updateItem(itemId, parsed.input) : s.createItem(parsed.input)));
    if (r.ok) router.push("/admin/menu");
  }

  return (
    <Card className="p-5 sm:p-6">
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t("fieldNameEn", lang)} value={draft.nameEn} onChange={(v) => set("nameEn", v)} error={err("nameEn")} />
          <TextField label={t("fieldNameBm", lang)} value={draft.nameBm} onChange={(v) => set("nameBm", v)} error={err("nameBm")} />
          <TextField
            label={t("fieldDescEn", lang)}
            value={draft.descEn}
            onChange={(v) => set("descEn", v)}
            error={err("descEn")}
            multiline
          />
          <TextField
            label={t("fieldDescBm", lang)}
            value={draft.descBm}
            onChange={(v) => set("descBm", v)}
            error={err("descBm")}
            multiline
          />
          <SelectField
            label={t("fieldCategory", lang)}
            value={draft.categoryId}
            onChange={(v) => set("categoryId", v)}
            error={err("categoryId")}
            options={sortCategories(categories).map((c) => ({ value: c.id, label: categoryName(c, lang) }))}
          />
          <MoneyField label={t("fieldPrice", lang)} value={draft.price} onChange={(v) => set("price", v)} error={err("priceSen")} />
          <NumberField
            label={t("fieldPrep", lang)}
            value={draft.prepTargetMin}
            onChange={(v) => set("prepTargetMin", v)}
            error={err("prepTargetMin")}
          />
        </div>
        <RadioGroupField
          legend={t("fieldSpice", lang)}
          value={draft.spiceLevel}
          onChange={(v) => set("spiceLevel", v)}
          error={err("spiceLevel")}
          options={([0, 1, 2, 3] as const).map((n) => ({ value: n, label: t(SPICE_KEYS[n], lang) }))}
        />
        <label className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-bold">
          <input type="checkbox" className="size-4 accent-ink" checked={draft.halal} onChange={(e) => set("halal", e.target.checked)} />
          {t("fieldHalal", lang)}
        </label>
        <CheckboxGroup
          legend={t("fieldAllergens", lang)}
          value={draft.allergens}
          onChange={(v) => set("allergens", v)}
          error={err("allergens")}
          options={ALLERGENS.map((a) => ({ value: a as string, label: allergenLabel(a, lang) }))}
        />
        <div className="flex flex-wrap items-start gap-4">
          <TextField
            className="min-w-60 flex-1"
            label={t("fieldImageUrl", lang)}
            type="url"
            inputMode="url"
            value={draft.imageUrl}
            onChange={(v) => set("imageUrl", v)}
            error={err("imageUrl")}
            hint={t("imageUrlHint", lang)}
          />
          {previewable(draft.imageUrl) ? (
            // A URL typed by staff: a plain <img> (next/image would need every host configured).
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={draft.imageUrl.trim()}
              alt={t("imagePreview", lang)}
              className="size-24 rounded-xl border border-line object-cover"
            />
          ) : null}
        </div>
        <Switch
          label={t("available", lang)}
          showLabel
          checked={draft.available}
          onChange={(v) => set("available", v)}
        />
        {save.error ? (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
            {save.error === "BAD_REQUEST" ? t("genericError", lang) : adminErrorText(save.error, lang)}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Link href="/admin/menu" className={buttonClass({ variant: "outline" })}>
            {t("cancel", lang)}
          </Link>
          <Button type="submit" variant="primary" disabled={save.busy} aria-busy={save.busy}>
            {t("save", lang)}
          </Button>
        </div>
      </form>
    </Card>
  );
}
