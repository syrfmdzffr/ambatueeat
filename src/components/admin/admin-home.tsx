"use client";
// /admin until plan 5's dashboard: one card per section the role may open. A role without the
// dashboard (PartTime) is sent on to its first allowed screen.
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useStaff } from "@/components/staff/staff-context";
import { Card } from "@/components/ui/card";
import { cx, focusRing } from "@/components/ui/cx";
import { t, type DictKey } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { firstAllowedHref, navFor } from "./nav";

const SECTION_DESC: Partial<Record<DictKey, DictKey>> = {
  navLiveOrders: "descLiveOrders",
  navHistory: "descHistory",
  navKitchen: "descKitchen",
  navTables: "descTables",
  navMenuItems: "descMenuItems",
  navCategories: "descCategories",
  navPromotions: "descPromotions",
  navStaff: "descStaff",
};

export function AdminHome() {
  const [lang] = useLang();
  const staff = useStaff();
  const router = useRouter();
  const role = staff.staff?.role ?? null;
  const allowed = staff.can("dashboard");
  const target = allowed ? null : firstAllowedHref(role);

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (!allowed) return null;
  const sections = navFor(role)
    .flatMap((g) => g.items)
    .filter((i) => i.href !== "/admin");

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <h1 className="text-[28px] leading-tight font-extrabold">{t("navDashboard", lang)}</h1>
      <p className="rounded-2xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm font-semibold">
        {t("dashboardSoon", lang)}
      </p>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sections.map(({ href, labelKey, icon: Icon }) => {
          const desc = SECTION_DESC[labelKey];
          return (
            <li key={href}>
              <Card className="h-full">
                <Link
                  href={href}
                  className={cx("flex h-full min-h-11 items-start gap-3 rounded-2xl p-5 hover:bg-surface", focusRing)}
                >
                  <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand">
                    <Icon size={20} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-base font-extrabold">{t(labelKey, lang)}</span>
                    {desc ? <span className="text-sm text-muted">{t(desc, lang)}</span> : null}
                  </span>
                  <ChevronRight aria-hidden size={18} className="mt-1 shrink-0 text-muted" />
                </Link>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
