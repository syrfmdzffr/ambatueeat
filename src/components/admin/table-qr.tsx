"use client";
// A table's QR code. It points at PUBLIC_BASE_URL (the build-time flag) when that is a valid http(s)
// URL, else at this page's origin; the server's Host header is never used. The code is drawn in the
// browser as SVG (no canvas, no innerHTML) and shown as an <img> with a data: URL.
import QRCode from "qrcode";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { cx } from "@/components/ui/cx";
import { isLocalOrigin, qrBaseUrl, tableQrUrl } from "@/domain/qr";
import type { DiningTable } from "@/domain/types";
import { tableLabel, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { clientBaseUrl } from "@/lib/env";

const noSubscribe = () => () => {};
const readBase = () => qrBaseUrl(clientBaseUrl(), window.location.origin);
const serverBase = () => null;

/** The base the QR codes point at: null on the server and during hydration, then known. */
export function useQrBase(): { base: string | null; local: boolean } {
  const base = useSyncExternalStore(noSubscribe, readBase, serverBase);
  return { base, local: base !== null && isLocalOrigin(base) };
}

export interface TableQrProps {
  table: DiningTable;
  /** Rendered width and height in px. */
  size?: number;
  base: string;
  /** Shown in the caption between the label and the URL (the print sheet's "Scan to order"). */
  extra?: ReactNode;
  className?: string;
  /** Classes for the table label in the caption. */
  labelClassName?: string;
}

export function TableQr({ table, size = 96, base, extra, className, labelClassName }: TableQrProps) {
  const [lang] = useLang();
  const url = tableQrUrl(base, table.qrToken);
  const [drawn, setDrawn] = useState<{ url: string; src: string } | null>(null);

  useEffect(() => {
    let live = true;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" })
      .then((svg) => {
        if (live) setDrawn({ url, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
      })
      .catch((e: unknown) => console.error("[admin] QR code failed", e));
    return () => {
      live = false;
    };
  }, [url]);

  const label = tableLabel(table, lang);
  const src = drawn?.url === url ? drawn.src : null;
  return (
    <figure className={cx("flex flex-col items-center gap-1.5", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- a data: URL drawn in the browser; next/image adds nothing.
        <img src={src} alt={tf("qrAlt", lang, { table: label })} width={size} height={size} className="bg-white" />
      ) : (
        <span aria-hidden style={{ width: size, height: size }} className="block animate-pulse rounded bg-surface" />
      )}
      <figcaption className="flex flex-col items-center gap-0.5 text-center">
        <span className={cx("font-bold", labelClassName)}>{label}</span>
        {extra}
        <span className="font-mono text-[11px] break-all text-muted">{url}</span>
      </figcaption>
    </figure>
  );
}
