"use client";
// Admin (Owner only): staff. Name, the staff ID they sign in with, role, type and hourly rate
// (Part-time only; stored and shown, no payroll). The store keeps at least one Owner (LAST_OWNER).
// Real mode only: "Set password" sets or resets a password, which signs that person out everywhere,
// and your own row has no Delete (the API refuses it too). Demo mode has no sign-in, so no passwords.
import { KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useStaff } from "@/components/staff/staff-context";
import { setStaffPassword } from "@/auth/staff-client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cx } from "@/components/ui/cx";
import {
  checkEmployee,
  checkPassword,
  parseRinggit,
  ringgitInput,
  type EmployeeInput,
  type FieldErrors,
} from "@/domain/admin-input";
import { formatRM } from "@/domain/money";
import { ROLES } from "@/domain/permissions";
import type { Employee, Role } from "@/domain/types";
import { roleLabel, t, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { ConfirmDialog } from "./confirm-dialog";
import { EditDialog, MoneyField, SelectField, TextField, useFocusFirstInvalid } from "./form";
import { adminErrorText, useAdminAction, useAdminData } from "./use-admin-data";

type EmploymentType = Employee["type"];

interface StaffDraft {
  name: string;
  role: Role;
  type: EmploymentType;
  rate: string;
}

/** A draft as EmployeeInput: the rate is typed in RM and only kept for Part-time. */
export function staffDraftToInput(d: StaffDraft): { input: EmployeeInput } | { errors: FieldErrors<EmployeeInput> } {
  let hourlyRateSen: number | null = null;
  if (d.type === "PartTime") hourlyRateSen = parseRinggit(d.rate) ?? NaN;
  const checked = checkEmployee({ name: d.name, role: d.role, type: d.type, hourlyRateSen });
  return checked.ok ? { input: checked.value } : { errors: checked.errors };
}

type Editing = { employee: Employee | null; draft: StaffDraft };
type PasswordDraft = { employee: Employee; password: string; confirm: string };
type PasswordErrors = { password?: string; confirm?: string };

const cell = "px-3 py-2.5 align-middle";

export function Staff() {
  const [lang] = useLang();
  const me = useStaff();
  const { data, error, reload } = useAdminData<Employee[]>((store) => store.listEmployees(), {
    refreshOn: (e) => e.type === "catalog.changed" && e.kind === "staff",
  });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<FieldErrors<EmployeeInput>>({});
  const [deleting, setDeleting] = useState<Employee | null>(null);
  const [pw, setPw] = useState<PasswordDraft | null>(null);
  const [pwErrors, setPwErrors] = useState<PasswordErrors>({});
  const [status, setStatus] = useState("");
  const save = useAdminAction();
  const remove = useAdminAction();
  const pwAction = useAdminAction();
  const dialogBody = useRef<HTMLDivElement>(null);
  const focusInvalid = useFocusFirstInvalid(dialogBody);
  const pwBody = useRef<HTMLDivElement>(null);
  const focusPwInvalid = useFocusFirstInvalid(pwBody);

  const typeLabel = (type: EmploymentType) => roleLabel(type, lang);
  const roleOptions = ROLES.map((r) => ({ value: r, label: roleLabel(r, lang) }));
  const typeOptions = (["FullTime", "PartTime"] as const).map((v) => ({ value: v, label: typeLabel(v) }));

  function openEditor(employee: Employee | null) {
    setErrors({});
    save.clearError();
    setEditing({
      employee,
      draft: employee
        ? {
            name: employee.name,
            role: employee.role,
            type: employee.type,
            rate: employee.hourlyRateSen === null ? "" : ringgitInput(employee.hourlyRateSen),
          }
        : { name: "", role: "FullTime", type: "FullTime", rate: "" },
    });
  }

  function setDraft(patch: Partial<StaffDraft>) {
    setEditing((e) => {
      if (!e) return e;
      const draft = { ...e.draft, ...patch };
      // A Part-time role is always Part-time employment.
      if (patch.role === "PartTime") draft.type = "PartTime";
      return { ...e, draft };
    });
  }

  async function submit() {
    if (!editing) return;
    const parsed = staffDraftToInput(editing.draft);
    if ("errors" in parsed) {
      setErrors(parsed.errors);
      focusInvalid();
      return;
    }
    setErrors({});
    const id = editing.employee?.id;
    const r = await save.run((s) => (id ? s.updateEmployee(id, parsed.input) : s.createEmployee(parsed.input)));
    if (r.ok) {
      setEditing(null);
      await reload();
    } else if (r.error === "NOT_FOUND") await reload();
  }

  async function confirmDelete(employee: Employee) {
    const r = await remove.run((s) => s.deleteEmployee(employee.id));
    if (r.ok || r.error === "NOT_FOUND") {
      if (r.ok) setDeleting(null);
      await reload();
    }
  }

  function openPassword(employee: Employee) {
    setPwErrors({});
    pwAction.clearError();
    setPw({ employee, password: "", confirm: "" });
  }

  async function submitPassword() {
    if (!pw) return;
    const next: PasswordErrors = {};
    if (checkPassword(pw.password)) next.password = t("errPasswordLength", lang);
    else if (pw.confirm !== pw.password) next.confirm = t("errPasswordMismatch", lang);
    setPwErrors(next);
    if (next.password || next.confirm) {
      focusPwInvalid();
      return;
    }
    const { employee, password } = pw;
    const r = await pwAction.run(() => setStaffPassword(employee.id, password));
    if (!r.ok) return;
    setPw(null);
    setStatus(
      employee.id === me.staff?.id ? t("passwordSetSelf", lang) : tf("passwordSet", lang, { name: employee.name }),
    );
  }

  const rateError = () => {
    if (!errors.hourlyRateSen) return null;
    return t("errRate", lang);
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-tight font-extrabold">{t("navStaff", lang)}</h1>
        <Button variant="primary" onClick={() => openEditor(null)}>
          <Plus aria-hidden size={18} />
          {t("addStaff", lang)}
        </Button>
      </div>

      {me.demo ? <p className="text-sm text-muted">{t("staffDemoNote", lang)}</p> : null}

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
                  {t("colName", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colStaffId", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colRole", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colType", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t("colRate", lang)}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  <span className="sr-only">{t("colActions", lang)}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((e) => {
                const self = e.id === me.staff?.id;
                return (
                  <tr key={e.id} className="border-b border-line last:border-b-0">
                    <th scope="row" className={cx(cell, "text-left font-bold")}>
                      {e.name}
                    </th>
                    <td className={cx(cell, "font-mono")}>{e.id}</td>
                    <td className={cell}>{roleLabel(e.role, lang)}</td>
                    <td className={cell}>{typeLabel(e.type)}</td>
                    <td className={cx(cell, "tabular-nums")}>
                      {e.hourlyRateSen === null ? "—" : tf("ratePerHour", lang, { amount: formatRM(e.hourlyRateSen) })}
                    </td>
                    <td className={cell}>
                      <span className="flex justify-end gap-1">
                        {!me.demo ? (
                          <Button
                            variant="ghost"
                            className="min-w-11 px-0"
                            aria-label={tf("setPasswordFor", lang, { name: e.name })}
                            onClick={() => openPassword(e)}
                          >
                            <KeyRound aria-hidden size={18} />
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          className="min-w-11 px-0"
                          aria-label={tf("editNamed", lang, { name: e.name })}
                          onClick={() => openEditor(e)}
                        >
                          <Pencil aria-hidden size={18} />
                        </Button>
                        {me.demo || !self ? (
                          <Button
                            variant="ghost"
                            className="min-w-11 px-0"
                            aria-label={tf("deleteNamed", lang, { name: e.name })}
                            onClick={() => {
                              remove.clearError();
                              setDeleting(e);
                            }}
                          >
                            <Trash2 aria-hidden size={18} />
                          </Button>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {data.length === 0 ? <p className="p-5 text-sm text-muted">{t("noStaff", lang)}</p> : null}
        </Card>
      )}

      {editing ? (
        <EditDialog
          title={t(editing.employee ? "editStaff" : "addStaff", lang)}
          onSave={submit}
          onClose={() => setEditing(null)}
          error={save.error ? adminErrorText(save.error, lang) : null}
        >
          <div ref={dialogBody} className="flex flex-col gap-4">
            <TextField
              label={t("fieldName", lang)}
              value={editing.draft.name}
              onChange={(name) => setDraft({ name })}
              error={errors.name ? t("errName", lang) : null}
            />
            <SelectField
              label={t("fieldRole", lang)}
              value={editing.draft.role}
              onChange={(v) => setDraft({ role: v as Role })}
              options={roleOptions}
              error={errors.role ? t("errFormat", lang) : null}
            />
            <SelectField
              label={t("fieldType", lang)}
              value={editing.draft.type}
              onChange={(v) => setDraft({ type: v as EmploymentType })}
              options={typeOptions}
              error={errors.type === "mismatch" ? t("errTypeMismatch", lang) : errors.type ? t("errFormat", lang) : null}
            />
            {editing.draft.type === "PartTime" ? (
              <MoneyField
                label={t("fieldRate", lang)}
                value={editing.draft.rate}
                onChange={(rate) => setDraft({ rate })}
                error={rateError()}
              />
            ) : null}
          </div>
        </EditDialog>
      ) : null}

      {pw ? (
        <EditDialog
          title={tf("setPasswordFor", lang, { name: pw.employee.name })}
          saveLabel={t("setPassword", lang)}
          onSave={submitPassword}
          onClose={() => setPw(null)}
          error={pwAction.error ? adminErrorText(pwAction.error, lang) : null}
        >
          <div ref={pwBody} className="flex flex-col gap-4">
            <TextField
              label={t("fieldNewPassword", lang)}
              type="password"
              autoComplete="new-password"
              value={pw.password}
              onChange={(password) => setPw((p) => (p ? { ...p, password } : p))}
              error={pwErrors.password}
            />
            <TextField
              label={t("fieldConfirmPassword", lang)}
              type="password"
              autoComplete="new-password"
              value={pw.confirm}
              onChange={(confirm) => setPw((p) => (p ? { ...p, confirm } : p))}
              error={pwErrors.confirm}
            />
          </div>
        </EditDialog>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={tf("confirmDelete", lang, { name: deleting.name })}
          body={t("deleteStaffBody", lang)}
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
