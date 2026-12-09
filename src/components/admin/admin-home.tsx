"use client";
// /admin: the insights dashboard. A role without the dashboard (PartTime) is sent on to its first
// allowed screen.
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useStaff } from "@/components/staff/staff-context";
import { Dashboard } from "./dashboard/dashboard";
import { firstAllowedHref } from "./nav";

export function AdminHome() {
  const staff = useStaff();
  const router = useRouter();
  const role = staff.staff?.role ?? null;
  const allowed = staff.can("dashboard");
  const target = allowed ? null : firstAllowedHref(role);

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (!allowed) return null;
  return <Dashboard />;
}
