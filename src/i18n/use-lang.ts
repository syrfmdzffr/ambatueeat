"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Lang } from "./dict";

export const LANG_STORAGE_KEY = "ambatueeat:lang";

const listeners = new Set<() => void>();
/** Used only when localStorage cannot be written. */
let memoryLang: Lang | null = null;

function readLang(): Lang {
  try {
    return localStorage.getItem(LANG_STORAGE_KEY) === "bm" ? "bm" : "en";
  } catch {
    return "en";
  }
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  // Other tabs changing the language.
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === LANG_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** The server (and hydration) always render English; the stored choice is applied right after. */
const getServerSnapshot = (): Lang => "en";

export function setLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Storage unavailable (private mode, quota): the change still applies until reload.
    memoryLang = lang;
  }
  // BCP 47 code for Bahasa Melayu is "ms"; screen readers and translation tools read it.
  if (typeof document !== "undefined") document.documentElement.lang = lang === "bm" ? "ms" : "en";
  for (const fn of listeners) fn();
}

function getSnapshot(): Lang {
  return memoryLang ?? readLang();
}

/** Current UI language, shared by every component and persisted to localStorage. */
export function useLang(): [Lang, (l: Lang) => void] {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const set = useCallback((l: Lang) => setLang(l), []);
  return [lang, set];
}
