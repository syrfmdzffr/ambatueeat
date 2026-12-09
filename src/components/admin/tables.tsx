"use client";
// Admin: Tables & QR. Every non-archived table in floor order with its status, QR code and token.
// Rename any time; a new QR code or a delete needs the table free (the store says TABLE_OCCUPIED
// otherwise, and the buttons say so first). A table with history is archived, not removed.
import { Pencil, Plus, Printer, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tag } from "@/components/ui/tag";
import { checkTable, type FieldErrors, type TableInput } from "@/domain/admin-input";
import type { DiningTable } from "@/domain/types";
import { t, tableLabel, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { ConfirmDialog } from "./confirm-dialog";
import { EditDialog, TextField, useFocusFirstInvalid } from "./form";
import { TableQr, useQrBase } from "./table-qr";
import { adminErrorText, useAdminAction, useAdminData } from "./use-admin-data";

/** Non-archived tables in floor order: by name, numbers compared as numbers ("Table 2" before "Table 10"). */
export function floorOrder(tables: DiningTable[]): DiningTable[] {
  return tables
    .filter((x) => !x.archived)
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
}

export function isTableBusy(table: DiningTable): boolean {
  return table.status !== "Available";
}

type Editing = { table: DiningTable | null; name: string };

const cell = "px-3 py-2.5 align-middle";

export function Tables() {
  const [lang] = useLang();
  const { data, error, reload } = useAdminData<DiningTable[]>((store) => store.listTables(), {
    refreshOn: (e) => (e.type === "catalog.changed" && e.kind === "tables") || e.type === "order.changed",
  });
  const { base, local } = useQrBase();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<FieldErrors<TableInput>>({});
  const [deleting, setDeleting] = useState<DiningTable | null>(null);
  const [retokening, setRetokening] = useState<DiningTable | null>(null);
  const [status, setStatus] = useState("");
  const save = useAdminAction();
  const remove = useAdminAction();
  const retoken = useAdminAction();
  const dialogBody = useRef<HTMLDivElement>(null);
  const focusInvalid = useFocusFirstInvalid(dialogBody);
  const hintId = useId();

  const rows = useMemo(() => floorOrder(data ?? []), [data]);
  const label = (x: DiningTable) => tableLabel(x, lang);

  function openEditor(table: DiningTable | null) {
    setErrors({});
    save.clearError();
    setEditing({ table, name: table?.name ?? "" });
  }

  async function submit() {
    if (!editing) return;
    const checked = checkTable({ name: editing.name });
    if (!checked.ok) {
      setErrors(checked.errors);
      focusInvalid();
      return;
    }
    setErrors({});
    const id = editing.table?.id;
    const r = await save.run((s) => (id ? s.updateTable(id, checked.value) : s.createTable(checked.value)));
    if (r.ok) {
      setEditing(null);
      await reload();
    } else if (r.error === "NOT_FOUND") await reload();
  }

  async function confirmDelete(table: DiningTable) {
    const r = await remove.run((s) => s.deleteTable(table.id));
    if (!r.ok) {
      if (r.error === "NOT_FOUND" || r.error === "TABLE_OCCUPIED") await reload();
      return;
    }
    setDeleting(null);
    setStatus(t(r.value.archived ? "tableArchived" : "tableDeleted", lang));
    await reload();
  }

  async function confirmRetoken(table: DiningTable) {
    const r = await retoken.run((s) => s.regenerateTableToken(table.id));
    if (!r.ok) {
      if (r.error === "NOT_FOUND" || r.error === "TABLE_OCCUPIED") await reload();
      return;
    }
    setRetokening(null);
    setStatus("");
    await reload();
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-tight font-extrabold">{t("navTables", lang)}</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/tables/print" className={buttonClass({ variant: "outline" })}>
            <Printer aria-hidden size={18} />
            {t("printQrSheet", lang)}
          </Link>
          <Button variant="primary" onClick={() => openEditor(null)}>
            <Plus aria-hidden size={18} />
            {t("addTable", lang)}
          </Button>
        </div>
      </div>

      {local ? (
        <p role="note" className="flex items-start gap-2 rounded-2xl border-[1.5px] border-brand bg-brand-50 p-4 text-sm font-semibold">
          <TriangleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />
          {t("qrLocalWarning", lang)}
        </p>
      ) : null}

      <p role="status" className="-my-2.5 text-sm font-semibold">
        {status}
      </p>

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
                  {t("colTable", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colStatus", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colQr", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colToken", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  <span className="sr-only">{t("colActions", lang)}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((table) => {
                const busy = isTableBusy(table);
                const describedBy = busy ? `${hintId}-${table.id}` : undefined;
                return (
                  <tr key={table.id} className="border-b border-line last:border-b-0">
                    <th scope="row" className={`${cell} text-left font-bold`}>
                      {label(table)}
                    </th>
                    <td className={cell}>
                      <Tag tone={busy ? "brand" : "neutral"}>{t(busy ? "statusOccupied" : "available", lang)}</Tag>
                    </td>
                    <td className={cell}>
                      {base ? (
                        <TableQr table={table} base={base} size={96} className="w-40 text-xs" />
                      ) : (
                        <span aria-hidden className="block size-24 animate-pulse rounded bg-surface" />
                      )}
                    </td>
                    <td className={`${cell} font-mono`}>{table.qrToken}</td>
                    <td className={cell}>
                      <div className="flex flex-col items-end gap-1">
                        <span className="flex flex-wrap justify-end gap-1">
                          <Button variant="ghost" onClick={() => openEditor(table)}>
                            <Pencil aria-hidden size={16} />
                            {t("rename", lang)}
                          </Button>
                          <Button
                            variant="ghost"
                            disabled={busy}
                            aria-describedby={describedBy}
                            onClick={() => {
                              retoken.clearError();
                              setRetokening(table);
                            }}
                          >
                            <RefreshCw aria-hidden size={16} />
                            {t("newQrCode", lang)}
                          </Button>
                          <Button
                            variant="ghost"
                            disabled={busy}
                            aria-describedby={describedBy}
                            onClick={() => {
                              remove.clearError();
                              setDeleting(table);
                            }}
                          >
                            <Trash2 aria-hidden size={16} />
                            {t("delete", lang)}
                          </Button>
                        </span>
                        {busy ? (
                          <span id={describedBy} className="text-xs text-muted">
                            {t("errTableOccupied", lang)}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 ? <p className="p-5 text-sm text-muted">{t("noTables", lang)}</p> : null}
        </Card>
      )}

      {editing ? (
        <EditDialog
          title={editing.table ? tf("renameTable", lang, { name: label(editing.table) }) : t("addTable", lang)}
          onSave={submit}
          onClose={() => setEditing(null)}
          error={save.error ? adminErrorText(save.error, lang) : null}
        >
          <div ref={dialogBody} className="flex flex-col gap-4">
            <TextField
              label={t("fieldTableName", lang)}
              value={editing.name}
              onChange={(name) => setEditing((e) => (e ? { ...e, name } : e))}
              error={errors.name ? t("errTableName", lang) : null}
            />
          </div>
        </EditDialog>
      ) : null}

      {retokening ? (
        <ConfirmDialog
          title={tf("newQrTitle", lang, { table: label(retokening) })}
          body={tf("newQrBody", lang, { table: label(retokening) })}
          confirmLabel={t("newQrCode", lang)}
          error={retoken.error ? adminErrorText(retoken.error, lang) : null}
          onConfirm={() => confirmRetoken(retokening)}
          onClose={() => setRetokening(null)}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={tf("confirmDelete", lang, { name: label(deleting) })}
          body={t("deleteTableBody", lang)}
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
