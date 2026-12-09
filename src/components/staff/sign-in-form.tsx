"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cx, focusRing } from "@/components/ui/cx";
import { t, type DictKey } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { useStaff } from "./staff-context";

type Failure = "invalid" | "rateLimited" | "notConfigured" | "error";

const failureCopy: Record<Failure, DictKey> = {
  invalid: "signInInvalid",
  rateLimited: "signInLimited",
  notConfigured: "authNotConfigured",
  error: "genericError",
};

const fieldClass = cx("min-h-12 rounded-[14px] border-[1.5px] border-ink bg-bg px-4 text-base", focusRing);

/**
 * Staff ID + password. Every failure shows one line (the same one for an unknown ID and a wrong
 * password) and clears the password; the ID is kept.
 */
export function SignInForm() {
  const [lang] = useLang();
  const staff = useStaff();
  const [employeeId, setEmployeeId] = useState("");
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const idField = useId();
  const passwordField = useId();
  const errorId = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const result = await staff.signIn(employeeId.trim(), password);
    // On success the gate swaps this form for the page.
    if (result.ok) return;
    setFailure(result.reason);
    setPassword("");
    setBusy(false);
  }

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm p-6">
        <form onSubmit={submit} noValidate aria-labelledby={titleId} className="flex flex-col gap-5">
          <h1 id={titleId} className="text-[22px] leading-tight font-extrabold">
            {t("signInTitle", lang)}
          </h1>
          <div className="flex flex-col gap-2">
            <label htmlFor={idField} className="text-sm font-bold">
              {t("staffId", lang)}
            </label>
            <input
              id={idField}
              name="employeeId"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              aria-describedby={failure ? errorId : undefined}
              className={fieldClass}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor={passwordField} className="text-sm font-bold">
              {t("password", lang)}
            </label>
            <input
              id={passwordField}
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={failure === "invalid"}
              aria-describedby={failure ? errorId : undefined}
              className={fieldClass}
            />
          </div>
          {failure ? (
            <p id={errorId} role="alert" className="text-sm font-semibold text-red-800">
              {t(failureCopy[failure], lang)}
            </p>
          ) : null}
          <Button type="submit" variant="primary" size="lg" disabled={busy} aria-busy={busy}>
            {t("signIn", lang)}
          </Button>
        </form>
      </Card>
    </div>
  );
}
