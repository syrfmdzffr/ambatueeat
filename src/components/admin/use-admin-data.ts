"use client";
// Loading and writing for the admin pages. Pages load in effects (they read no request data), keep
// fresh from the bus, and turn store errors into copy:
//   useAdminData   loads, reloads on demo.reset and on the events a page names; latest answer wins.
//   useAdminAction runs one write at a time (a synchronous guard stops a double submit).
// UNAUTHENTICATED (real mode, the session ended) asks the staff provider to look again, so the gate
// swaps the page for the sign-in form. FORBIDDEN is "denied": the role lost the permission.
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { useStaff } from "@/components/staff/staff-context";
import { isStoreError, type DataStore, type StoreErrorCode } from "@/data/store";
import { useBus, useStore } from "@/data/store-provider";
import { t, type DictKey, type Lang } from "@/i18n/dict";
import { createLatestOnly } from "@/lib/latest-only";
import type { AppEvent } from "@/realtime/events";

export type AdminLoadError = "denied" | "failed";

export interface AdminDataOptions {
  /** Reload when this returns true (demo.reset always reloads). */
  refreshOn?: (e: AppEvent) => boolean;
  /** Reload when any of these change (a filter, a page number). */
  deps?: readonly unknown[];
}

export function useAdminData<T>(
  load: (store: DataStore) => Promise<T>,
  opts: AdminDataOptions = {},
): { data: T | null; error: AdminLoadError | null; reload(): Promise<void> } {
  const store = useStore();
  const bus = useBus();
  const { refresh: refreshStaff } = useStaff();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<AdminLoadError | null>(null);
  const [latest] = useState(createLatestOnly);
  // The newest `load` (pages pass inline functions); `deps` decide when to call it again.
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const reload = useCallback(async (): Promise<void> => {
    try {
      const r = await latest(() => loadRef.current(store));
      if (!r.current) return;
      setData(r.value);
      setError(null);
    } catch (failure) {
      const { current, error: e } = failure as { current: boolean; error: unknown };
      if (!current) return;
      if (isStoreError(e, "FORBIDDEN")) {
        setError("denied");
        return;
      }
      if (isStoreError(e, "UNAUTHENTICATED")) void refreshStaff();
      else console.error("[admin] load failed", e);
      setError("failed");
    }
  }, [latest, store, refreshStaff]);

  const deps = opts.deps ?? [];
  useEffect(() => {
    // State is only set once the store answers.
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `deps` is the caller's list of reload triggers.
  }, [reload, ...deps]);

  const onEvent = useEffectEvent((e: AppEvent) => {
    if (e.type === "demo.reset" || opts.refreshOn?.(e)) void reload();
  });
  useEffect(() => bus.subscribe((e) => onEvent(e)), [bus]);

  return { data, error, reload };
}

export type AdminActionError = StoreErrorCode | "failed";
export type AdminActionResult<T> = { ok: true; value: T } | { ok: false; error: AdminActionError | "busy" };

export function useAdminAction(): {
  /** Runs one write; a second call while one runs is refused with "busy" without touching the store. */
  run<T>(fn: (store: DataStore) => Promise<T>): Promise<AdminActionResult<T>>;
  busy: boolean;
  error: AdminActionError | null;
  clearError(): void;
} {
  const store = useStore();
  const { refresh: refreshStaff } = useStaff();
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AdminActionError | null>(null);

  const run = useCallback(
    async <T>(fn: (store: DataStore) => Promise<T>): Promise<AdminActionResult<T>> => {
      if (busyRef.current) return { ok: false, error: "busy" };
      busyRef.current = true;
      setBusy(true);
      setError(null);
      try {
        return { ok: true, value: await fn(store) };
      } catch (e) {
        const code: AdminActionError = isStoreError(e) ? e.code : "failed";
        if (code === "UNAUTHENTICATED") void refreshStaff();
        if (code === "failed") console.error("[admin] write failed", e);
        setError(code);
        return { ok: false, error: code };
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [store, refreshStaff],
  );

  const clearError = useCallback(() => setError(null), []);
  return { run, busy, error, clearError };
}

const ERROR_COPY: Partial<Record<AdminActionError, DictKey>> = {
  IN_USE: "errInUse",
  DUPLICATE: "errDuplicate",
  TABLE_OCCUPIED: "errTableOccupied",
  LAST_OWNER: "errLastOwner",
  FORBIDDEN: "errForbidden",
  UNAUTHENTICATED: "errSignedOut",
  NOT_FOUND: "errNotFound",
};

/**
 * Copy for a failed admin write. `overrides` picks a page's own wording (IN_USE means "move the
 * dishes" on Categories and "switch it off" on Promotions). Anything unmapped is genericError.
 */
export function adminErrorText(
  code: AdminActionError,
  lang: Lang,
  overrides: Partial<Record<AdminActionError, DictKey>> = {},
): string {
  return t(overrides[code] ?? ERROR_COPY[code] ?? "genericError", lang);
}
