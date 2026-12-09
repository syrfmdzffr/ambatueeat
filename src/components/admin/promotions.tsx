"use client";
// Admin: promotions. Code, percent off, the window as Malaysia dates, and a state tag (Active,
// Scheduled, Expired, Off). Dates are whole Malaysia days: from = midnight of the first day, to =
// one second before midnight after the last day (the seed's convention). A code any order used
// cannot be deleted; switch it off instead.
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useNow } from "@/components/kitchen/use-now";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cx } from "@/components/ui/cx";
import { Tag, type TagTone } from "@/components/ui/tag";
import { checkPromotion, type FieldErrors, type PromotionInput } from "@/domain/admin-input";
import { promoState, type PromoState } from "@/domain/invoice";
import { mytYmd, mytYmdStart } from "@/domain/myt";
import type { Promotion } from "@/domain/types";
import { t, tf, type DictKey } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { ConfirmDialog } from "./confirm-dialog";
import { controlClass, EditDialog, Field, NumberField, Switch, TextField, useFocusFirstInvalid } from "./form";
import { adminErrorText, useAdminAction, useAdminData } from "./use-admin-data";

const DAY_MS = 86_400_000;
const systemNow = () => new Date();

interface PromoDraft {
  code: string;
  percent: string;
  from: string;
  to: string;
  active: boolean;
}

const STATE_COPY: Record<PromoState, { key: DictKey; tone: TagTone }> = {
  active: { key: "promoActive", tone: "brand" },
  scheduled: { key: "promoScheduled", tone: "neutral" },
  expired: { key: "promoExpired", tone: "neutral" },
  off: { key: "promoOff", tone: "danger" },
};

/** A draft as PromotionInput: Malaysia dates become the window's first and last second. */
export function promoDraftToInput(d: PromoDraft): { input: PromotionInput } | { errors: FieldErrors<PromotionInput> } {
  const from = mytYmdStart(d.from);
  const to = mytYmdStart(d.to);
  const pct = d.percent.trim();
  const checked = checkPromotion({
    code: d.code,
    percent: /^\d{1,3}$/.test(pct) ? Number(pct) : NaN,
    validFrom: from === null ? "" : new Date(from).toISOString(),
    validTo: to === null ? "" : new Date(to + DAY_MS - 1000).toISOString(),
    active: d.active,
  });
  return checked.ok ? { input: checked.value } : { errors: checked.errors };
}

function DateField({ label, value, onChange, error }: { label: string; value: string; onChange(v: string): void; error?: string | null }) {
  return (
    <Field label={label} error={error}>
      {(control) => (
        <input {...control} type="date" value={value} onChange={(e) => onChange(e.target.value)} className={controlClass} />
      )}
    </Field>
  );
}

type Editing = { promo: Promotion | null; draft: PromoDraft };

const cell = "px-3 py-2.5 align-middle";

export function Promotions({ now = systemNow }: { now?: () => Date }) {
  const [lang] = useLang();
  const current = useNow(now, 60_000);
  const { data, error, reload } = useAdminData<Promotion[]>((store) => store.listPromotions(), {
    refreshOn: (e) => e.type === "catalog.changed" && e.kind === "promotions",
  });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<FieldErrors<PromotionInput>>({});
  const [deleting, setDeleting] = useState<Promotion | null>(null);
  const save = useAdminAction();
  const remove = useAdminAction();
  const dialogBody = useRef<HTMLDivElement>(null);
  const focusInvalid = useFocusFirstInvalid(dialogBody);

  const rows = useMemo(() => [...(data ?? [])].sort((a, b) => a.code.localeCompare(b.code)), [data]);

  function openEditor(promo: Promotion | null) {
    setErrors({});
    save.clearError();
    const today = current ? mytYmd(current.getTime()) : "";
    setEditing({
      promo,
      draft: promo
        ? {
            code: promo.code,
            percent: String(promo.percent),
            from: mytYmd(Date.parse(promo.validFrom)),
            to: mytYmd(Date.parse(promo.validTo)),
            active: promo.active,
          }
        : { code: "", percent: "", from: today, to: today, active: true },
    });
  }

  async function submit() {
    if (!editing) return;
    const parsed = promoDraftToInput(editing.draft);
    if ("errors" in parsed) {
      setErrors(parsed.errors);
      focusInvalid();
      return;
    }
    setErrors({});
    const id = editing.promo?.id;
    const r = await save.run((s) => (id ? s.updatePromotion(id, parsed.input) : s.createPromotion(parsed.input)));
    if (r.ok) {
      setEditing(null);
      await reload();
    } else if (r.error === "NOT_FOUND") await reload();
  }

  async function confirmDelete(promo: Promotion) {
    const r = await remove.run((s) => s.deletePromotion(promo.id));
    if (r.ok || r.error === "NOT_FOUND") {
      if (r.ok) setDeleting(null);
      await reload();
    }
  }

  const setDraft = <K extends keyof PromoDraft>(key: K, value: PromoDraft[K]) =>
    setEditing((e) => (e ? { ...e, draft: { ...e.draft, [key]: value } } : e));

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-tight font-extrabold">{t("navPromotions", lang)}</h1>
        <Button variant="primary" onClick={() => openEditor(null)}>
          <Plus aria-hidden size={18} />
          {t("addPromotion", lang)}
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
                  {t("colCode", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colPercent", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colValid", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colState", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  <span className="sr-only">{t("colActions", lang)}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const state = current ? STATE_COPY[promoState(p, current)] : null;
                return (
                  <tr key={p.id} className="border-b border-line last:border-b-0">
                    <th scope="row" className={cx(cell, "text-left font-mono font-bold")}>
                      {p.code}
                    </th>
                    <td className={cx(cell, "tabular-nums")}>{p.percent}%</td>
                    <td className={cx(cell, "tabular-nums whitespace-nowrap")}>
                      {mytYmd(Date.parse(p.validFrom))} – {mytYmd(Date.parse(p.validTo))}
                    </td>
                    <td className={cell}>{state ? <Tag tone={state.tone}>{t(state.key, lang)}</Tag> : null}</td>
                    <td className={cell}>
                      <span className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          className="min-w-11 px-0"
                          aria-label={tf("editNamed", lang, { name: p.code })}
                          onClick={() => openEditor(p)}
                        >
                          <Pencil aria-hidden size={18} />
                        </Button>
                        <Button
                          variant="ghost"
                          className="min-w-11 px-0"
                          aria-label={tf("deleteNamed", lang, { name: p.code })}
                          onClick={() => {
                            remove.clearError();
                            setDeleting(p);
                          }}
                        >
                          <Trash2 aria-hidden size={18} />
                        </Button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 ? <p className="p-5 text-sm text-muted">{t("noPromotions", lang)}</p> : null}
        </Card>
      )}

      {editing ? (
        <EditDialog
          title={t(editing.promo ? "editPromotion" : "addPromotion", lang)}
          onSave={submit}
          onClose={() => setEditing(null)}
          error={save.error ? adminErrorText(save.error, lang, { IN_USE: "errInUsePromo" }) : null}
        >
          <div ref={dialogBody} className="flex flex-col gap-4">
            <TextField
              label={t("fieldCode", lang)}
              value={editing.draft.code}
              onChange={(v) => setDraft("code", v.toUpperCase())}
              error={errors.code ? t("errPromoCode", lang) : null}
            />
            <NumberField
              label={t("fieldPercent", lang)}
              value={editing.draft.percent}
              onChange={(v) => setDraft("percent", v)}
              error={errors.percent ? t("errPercent", lang) : null}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DateField
                label={t("fieldFrom", lang)}
                value={editing.draft.from}
                onChange={(v) => setDraft("from", v)}
                error={errors.validFrom ? t("errDate", lang) : null}
              />
              <DateField
                label={t("fieldTo", lang)}
                value={editing.draft.to}
                onChange={(v) => setDraft("to", v)}
                error={
                  errors.validTo === "order" ? t("errDateOrder", lang) : errors.validTo ? t("errDate", lang) : null
                }
              />
            </div>
            <Switch
              label={t("fieldActive", lang)}
              showLabel
              checked={editing.draft.active}
              onChange={(v) => setDraft("active", v)}
              onText={t("switchOn", lang)}
              offText={t("switchOff", lang)}
            />
          </div>
        </EditDialog>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={tf("confirmDelete", lang, { name: deleting.code })}
          body={t("deletePromotionBody", lang)}
          confirmLabel={t("delete", lang)}
          danger
          error={remove.error ? adminErrorText(remove.error, lang, { IN_USE: "errInUsePromo" }) : null}
          onConfirm={() => confirmDelete(deleting)}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}
