"use client";
// The admin frame: the sidebar (lg and up), the top bar and <main id="admin-main"> on the surface
// colour. Everything but main is hidden when printing (QR sheet, invoices). The parts that read the
// pathname wait inside <Suspense>, so a dynamic route (/admin/menu/[itemId]) still prerenders the
// frame and the page itself.
import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { useStaff } from "@/components/staff/staff-context";
import { cx, focusRing } from "@/components/ui/cx";
import { Sidebar } from "@/components/ui/sidebar";
import { t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import {
  AdminLogo,
  AdminTopBar,
  AdminTopBarFallback,
  BreadcrumbExtraContext,
  createBreadcrumbExtraStore,
  sidebarGroups,
} from "./admin-top-bar";
import { activeNavHref, navFor } from "./nav";

function AdminSidebar() {
  const [lang] = useLang();
  const staff = useStaff();
  const pathname = usePathname();
  const role = staff.staff?.role ?? null;
  return (
    <Sidebar
      groups={sidebarGroups(role, lang)}
      activeHref={activeNavHref(pathname, navFor(role)) ?? ""}
      header={<AdminLogo />}
      label={t("adminTitle", lang)}
      className="sticky top-0 h-dvh overflow-y-auto pt-5"
    />
  );
}

function SidebarFallback() {
  return <div aria-hidden className="h-dvh w-60 border-r border-line bg-bg" />;
}

export function AdminShell({ children }: { children: ReactNode }) {
  const [lang] = useLang();
  const [extra] = useState(createBreadcrumbExtraStore);
  return (
    <BreadcrumbExtraContext.Provider value={extra}>
      <div className="flex flex-1 bg-surface">
        <a
          href="#admin-main"
          className={cx(
            "sr-only rounded-xl bg-brand px-4 py-3 font-bold focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 print:hidden",
            focusRing,
          )}
        >
          {t("skipToContent", lang)}
        </a>
        <div className="hidden shrink-0 lg:block print:hidden">
          <Suspense fallback={<SidebarFallback />}>
            <AdminSidebar />
          </Suspense>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="sticky top-0 z-10 print:hidden">
            <Suspense fallback={<AdminTopBarFallback />}>
              <AdminTopBar />
            </Suspense>
          </div>
          <main id="admin-main" tabIndex={-1} className="flex flex-1 flex-col p-4 outline-none sm:p-6 lg:p-8 print:p-0">
            {children}
          </main>
        </div>
      </div>
    </BreadcrumbExtraContext.Provider>
  );
}
