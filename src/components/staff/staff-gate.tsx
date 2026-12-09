"use client";
// Which screen a staff page shows: a loading skeleton, the setup notice (real mode without
// SESSION_SECRET), the sign-in form, a "not allowed" notice, or the page. This is a convenience:
// the API checks the session and the permission on every request.
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import type { Permission } from "@/domain/permissions";
import type { Role } from "@/domain/types";
import { roleLabel, t, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { SignInForm } from "./sign-in-form";
import { useStaff } from "./staff-context";

export interface StaffGateProps {
  /** Roles that may see the page. */
  roles?: readonly Role[];
  /** A permission the role must hold (src/domain/permissions.ts). */
  permission?: Permission;
  children: ReactNode;
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <Card className="flex w-full max-w-md flex-col gap-2 p-6 text-base">{children}</Card>
    </div>
  );
}

export function StaffGate({ roles, permission, children }: StaffGateProps): ReactNode {
  const [lang] = useLang();
  const staff = useStaff();

  if (staff.status === "loading") {
    return (
      <div aria-busy="true" className="flex flex-1 items-center justify-center p-6">
        <span className="sr-only">{t("staffLoading", lang)}</span>
        <div aria-hidden="true" className="h-56 w-full max-w-sm animate-pulse rounded-2xl bg-surface" />
      </div>
    );
  }
  if (staff.status === "notConfigured") {
    return (
      <Notice>
        <h1 className="text-[22px] leading-tight font-extrabold">{t("signInTitle", lang)}</h1>
        <p role="alert" className="font-semibold">
          {t("authNotConfigured", lang)}
        </p>
      </Notice>
    );
  }
  if (staff.status === "signedOut" || !staff.staff) return <SignInForm />;

  const role = staff.staff.role;
  const allowed = (!roles || roles.includes(role)) && (!permission || staff.can(permission));
  if (!allowed) {
    return (
      <Notice>
        <p className="font-bold">{tf("notAllowed", lang, { role: roleLabel(role, lang) })}</p>
        {staff.demo ? <p className="text-muted">{t("notAllowedDemo", lang)}</p> : null}
      </Notice>
    );
  }
  return children;
}
