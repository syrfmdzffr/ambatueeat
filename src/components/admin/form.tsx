"use client";
// Form pieces for the admin pages. Every control has a visible label, is at least 44px tall, and
// shows its error under it, tied with aria-invalid and aria-describedby. Field errors come from the
// shared rules in src/domain/admin-input.ts (fieldErrorText turns an InputIssue into copy).
// To focus the first invalid field after a failed save, use focusFirstInvalid(form).
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { cx, focusRing } from "@/components/ui/cx";
import type { InputIssue } from "@/domain/admin-input";
import { t, type DictKey, type Lang } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";

const ISSUE_COPY: Record<InputIssue, DictKey> = {
  required: "errRequired",
  tooLong: "errTooLong",
  outOfRange: "errOutOfRange",
  format: "errFormat",
  order: "errFormat",
  mismatch: "errFormat",
};

/** Generic copy for an InputIssue; pages may pass their own wording per field instead. */
export function fieldErrorText(issue: InputIssue, lang: Lang): string {
  return t(ISSUE_COPY[issue], lang);
}

export const controlClass = cx(
  "min-h-11 w-full rounded-xl border-[1.5px] border-line bg-bg px-3 text-base",
  "aria-invalid:border-red-700",
  focusRing,
);

export interface ControlProps {
  id: string;
  "aria-invalid": boolean | undefined;
  "aria-describedby": string | undefined;
}

export interface FieldProps {
  label: string;
  error?: string | null;
  hint?: string;
  className?: string;
  /** Renders the control with the ids and aria the label and error need. */
  children(control: ControlProps): ReactNode;
}

/** Label, control and error. */
export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {hint ? (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-sm font-semibold text-red-800">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface TextFieldProps {
  label: string;
  value: string;
  onChange(value: string): void;
  error?: string | null;
  hint?: string;
  multiline?: boolean;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  type?: "text" | "url" | "password";
  autoComplete?: string;
  name?: string;
  /** Text shown inside the box before the value ("RM"). */
  prefix?: string;
  className?: string;
}

export function TextField({
  label,
  value,
  onChange,
  error,
  hint,
  multiline,
  inputMode,
  type = "text",
  autoComplete,
  name,
  prefix,
  className,
}: TextFieldProps) {
  return (
    <Field label={label} error={error} hint={hint} className={className}>
      {(control) =>
        multiline ? (
          <textarea
            {...control}
            name={name}
            rows={3}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={cx(controlClass, "py-2")}
          />
        ) : prefix ? (
          <div className="relative">
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-bold text-muted">
              {prefix}
            </span>
            <input
              {...control}
                name={name}
              type={type}
              inputMode={inputMode}
              autoComplete={autoComplete ?? "off"}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className={cx(controlClass, "pl-11")}
            />
          </div>
        ) : (
          <input
            {...control}
            name={name}
            type={type}
            inputMode={inputMode}
            autoComplete={autoComplete ?? "off"}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={controlClass}
          />
        )
      }
    </Field>
  );
}

/** A whole number typed as text (so a half-typed value is kept and checked on save). */
export function NumberField(props: Omit<TextFieldProps, "inputMode" | "multiline" | "type">) {
  return <TextField {...props} inputMode="numeric" />;
}

/** A price typed in RM (parse it with parseRinggit). */
export function MoneyField(props: Omit<TextFieldProps, "inputMode" | "multiline" | "type" | "prefix">) {
  return <TextField {...props} inputMode="decimal" prefix="RM" />;
}

export interface SelectFieldProps {
  label: string;
  value: string;
  onChange(value: string): void;
  options: { value: string; label: string }[];
  error?: string | null;
  className?: string;
}

export function SelectField({ label, value, onChange, options, error, className }: SelectFieldProps) {
  return (
    <Field label={label} error={error} className={className}>
      {(control) => (
        <select {...control} value={value} onChange={(e) => onChange(e.target.value)} className={controlClass}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

interface GroupProps<V extends string> {
  legend: string;
  options: { value: V; label: string }[];
  error?: string | null;
  className?: string;
}

function GroupFrame({
  legend,
  error,
  className,
  role,
  children,
}: {
  legend: string;
  error?: string | null;
  className?: string;
  role?: string;
  children(errorId: string | undefined): ReactNode;
}) {
  const id = useId();
  const errorId = error ? `${id}-error` : undefined;
  return (
    <fieldset role={role} aria-describedby={errorId} aria-invalid={error ? true : undefined} className={cx("flex flex-col gap-1.5", className)}>
      <legend className="pb-1.5 text-sm font-bold">{legend}</legend>
      <div className="flex flex-wrap gap-2">{children(errorId)}</div>
      {error ? (
        <p id={errorId} className="text-sm font-semibold text-red-800">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

const choiceClass = cx(
  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-[1.5px] border-line bg-bg px-3 text-sm font-semibold",
  "has-checked:border-ink has-checked:bg-brand-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink",
);

/** Checkboxes in a fieldset/legend; the value is the list of checked option values. */
export function CheckboxGroup<V extends string>({
  legend,
  options,
  value,
  onChange,
  error,
  className,
}: GroupProps<V> & { value: readonly V[]; onChange(value: V[]): void }) {
  return (
    <GroupFrame legend={legend} error={error} className={className}>
      {() =>
        options.map((o) => (
          <label key={o.value} className={choiceClass}>
            <input
              type="checkbox"
              className="size-4 accent-ink"
              checked={value.includes(o.value)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? options.map((x) => x.value).filter((v) => v === o.value || value.includes(v))
                    : value.filter((v) => v !== o.value),
                )
              }
            />
            {o.label}
          </label>
        ))
      }
    </GroupFrame>
  );
}

/** Native radios in a fieldset with role="radiogroup" (arrow keys work as browsers do). */
export function RadioGroupField<V extends string | number>({
  legend,
  options,
  value,
  onChange,
  error,
  className,
}: Omit<GroupProps<string>, "options"> & {
  options: { value: V; label: string }[];
  value: V;
  onChange(value: V): void;
}) {
  const name = useId();
  return (
    <GroupFrame legend={legend} error={error} className={className} role="radiogroup">
      {() =>
        options.map((o) => (
          <label key={String(o.value)} className={choiceClass}>
            <input
              type="radio"
              name={name}
              className="size-4 accent-ink"
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </label>
        ))
      }
    </GroupFrame>
  );
}

export interface SwitchProps {
  /** The accessible name ("Available", or "Available: Nasi Lemak Ayam" in a list). */
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
  disabled?: boolean;
  /** Show `label` next to the switch (otherwise it is only the accessible name). */
  showLabel?: boolean;
  /** Visible on/off words, so the state is never shown by colour alone. */
  onText?: string;
  offText?: string;
  className?: string;
}

/** A button with role="switch" and aria-checked; shows its state as text too. */
export function Switch({ label, checked, onChange, disabled, showLabel, onText, offText, className }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={showLabel ? undefined : label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        "inline-flex min-h-11 items-center gap-2 rounded-xl px-1 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50",
        focusRing,
        className,
      )}
    >
      <span
        aria-hidden
        className={cx(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-[1.5px] border-ink transition-colors",
          checked ? "bg-brand" : "bg-chip",
        )}
      >
        <span
          className={cx(
            "absolute size-4 rounded-full bg-ink transition-transform",
            checked ? "translate-x-5.5" : "translate-x-1",
          )}
        />
      </span>
      {showLabel ? <span>{label}</span> : null}
      {checked && onText ? <span aria-hidden>{onText}</span> : null}
      {!checked && offText ? <span aria-hidden>{offText}</span> : null}
    </button>
  );
}

export interface EditDialogProps {
  title: string;
  /** Saves; the dialog shows busy until it settles. The caller closes it (onClose) on success. */
  onSave(): Promise<void>;
  onClose(): void;
  /** A form-level error (adminErrorText), shown above the buttons. */
  error?: string | null;
  saveLabel?: string;
  children: ReactNode;
}

/**
 * A modal <dialog> holding a form: Save submits, Cancel and Escape close, focus starts on the
 * first field and goes back to the opener. Like ConfirmDialog, it never closes itself.
 */
export function EditDialog({ title, onSave, onClose, error, saveLabel, children }: EditDialogProps) {
  const [lang] = useLang();
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null | undefined>(undefined);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (openerRef.current === undefined)
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const opener = openerRef.current;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>("input, select, textarea")?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (opener) setTimeout(() => opener.isConnected && opener.focus(), 0);
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await onSave();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busyRef.current) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-bg p-0 text-ink backdrop:bg-ink/40"
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4 p-5">
        <h2 id={titleId} className="text-lg font-extrabold">
          {title}
        </h2>
        {children}
        {error ? (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" className="flex-1" disabled={busy} onClick={onClose}>
            {t("cancel", lang)}
          </Button>
          <Button type="submit" variant="primary" className="flex-1" disabled={busy} aria-busy={busy}>
            {saveLabel ?? t("save", lang)}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

/** Moves focus to the first control marked aria-invalid inside `root` (call after the errors render). */
export function focusFirstInvalid(root: ParentNode | null): void {
  root?.querySelector<HTMLElement>('[aria-invalid="true"]:is(input, select, textarea), fieldset[aria-invalid="true"] input')?.focus();
}

/**
 * After a failed save: call `focus()` once the errors are set; on the next commit focus moves to
 * the first invalid control inside the element `ref` points at.
 */
export function useFocusFirstInvalid(ref: { readonly current: ParentNode | null }): () => void {
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt > 0) focusFirstInvalid(ref.current);
  }, [attempt, ref]);
  return useCallback(() => setAttempt((n) => n + 1), []);
}
