"use client";
// /admin/tables/print: one card per active table, two columns on A4 (the @page rule is in
// globals.css). The shell is print:hidden, so only the cards reach the paper.
import { Printer } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { DiningTable } from "@/domain/types";
import { bm, en, t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { useBreadcrumbExtra } from "./admin-top-bar";
import { TableQr, useQrBase } from "./table-qr";
import { floorOrder } from "./tables";
import { useAdminData } from "./use-admin-data";

export function QrSheet() {
  const [lang] = useLang();
  useBreadcrumbExtra(t("qrSheetTitle", lang));
  const { data, error } = useAdminData<DiningTable[]>((store) => store.listTables(), {
    refreshOn: (e) => e.type === "catalog.changed" && e.kind === "tables",
  });
  const { base } = useQrBase();
  const tables = useMemo(() => floorOrder(data ?? []), [data]);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 print:max-w-none">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="text-[28px] leading-tight font-extrabold">{t("qrSheetTitle", lang)}</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/tables" className={buttonClass({ variant: "outline" })}>
            {t("navTables", lang)}
          </Link>
          <Button variant="primary" onClick={() => window.print()} disabled={!data || !base}>
            <Printer aria-hidden size={18} />
            {t("print", lang)}
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="font-semibold">
          {error === "denied" ? t("errForbidden", lang) : t("loadFailed", lang)}
        </p>
      ) : !data || !base ? (
        <div aria-busy="true" className="h-96 animate-pulse rounded-2xl bg-bg" />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2 print:gap-[8mm]">
          {tables.map((table) => (
            <Card key={table.id} className="flex break-inside-avoid justify-center p-6 print:border-ink print:shadow-none">
              <TableQr
                table={table}
                base={base}
                size={240}
                labelClassName="text-3xl font-extrabold"
                className="gap-3"
                extra={
                  <span className="flex flex-col text-base font-semibold">
                    <span>{en.scanToOrder}</span>
                    <span lang="ms" className="text-muted">
                      {bm.scanToOrder}
                    </span>
                  </span>
                }
              />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
