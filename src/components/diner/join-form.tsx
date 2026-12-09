"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { cx, focusRing } from "@/components/ui/cx";
import { isStoreError } from "@/data/store";
import { normalizeDisplayName } from "@/domain/limits";
import { t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";

export interface JoinFormProps {
  /** Prefilled name (the last one this browser joined with). */
  initialName: string;
  /** Joins the session. A BAD_REQUEST shows the name error; other errors show a generic one. */
  onJoin(name: string): Promise<void>;
}

/** "Who's eating?": asks for a display name before the diner can use the table's cart. */
export function JoinForm({ initialName, onJoin }: JoinFormProps) {
  const [lang] = useLang();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<"name" | "generic" | null>(null);
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  const errorId = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const valid = normalizeDisplayName(name);
    if (valid === null) {
      setError("name");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onJoin(valid);
    } catch (err) {
      setError(isStoreError(err, "BAD_REQUEST") ? "name" : "generic");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-5 px-5 pt-6 pb-8">
      <h1 className="text-[22px] leading-tight font-extrabold">{t("joinTitle", lang)}</h1>
      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-sm font-bold">
          {t("joinName", lang)}
        </label>
        <input
          id={inputId}
          name="displayName"
          autoComplete="nickname"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={error === "name"}
          aria-describedby={error ? errorId : undefined}
          className={cx(
            "min-h-12 rounded-[14px] border-[1.5px] border-ink bg-bg px-4 text-base",
            focusRing,
            error === "name" && "border-red-700",
          )}
        />
        {error ? (
          <p id={errorId} role="alert" className="text-sm font-semibold text-red-800">
            {t(error === "name" ? "joinNameInvalid" : "genericError", lang)}
          </p>
        ) : null}
      </div>
      <Button type="submit" variant="primary" size="lg" disabled={busy}>
        {t("joinButton", lang)}
      </Button>
    </form>
  );
}
