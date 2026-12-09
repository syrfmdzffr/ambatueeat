"use client";
// Rings the new-order chime without fighting the browser. A refused play() never becomes an
// unhandled rejection: NotAllowedError (autoplay blocked) sets `blocked`, so the board can ask
// for a tap. The first pointerdown/keydown anywhere on the page primes the audio once.
import { useCallback, useEffect, useState } from "react";
import type { Chime } from "./sound";

function isNotAllowed(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { name?: unknown }).name === "NotAllowedError";
}

export function useNewOrderChime(
  chime: Chime,
  enabled: boolean,
): { ring(): void; blocked: boolean; unblock(): void } {
  const [blocked, setBlocked] = useState(false);

  const ring = useCallback(() => {
    if (!enabled) return;
    chime.play().catch((e: unknown) => {
      if (isNotAllowed(e)) setBlocked(true);
      else console.warn("[kitchen] chime failed", e);
    });
  }, [chime, enabled]);

  const unblock = useCallback(() => {
    chime.prime();
    setBlocked(false);
  }, [chime]);

  useEffect(() => {
    const opts = { capture: true } as const;
    const onGesture = () => {
      remove();
      chime.prime();
      setBlocked(false);
    };
    const remove = () => {
      document.removeEventListener("pointerdown", onGesture, opts);
      document.removeEventListener("keydown", onGesture, opts);
    };
    document.addEventListener("pointerdown", onGesture, opts);
    document.addEventListener("keydown", onGesture, opts);
    return remove;
  }, [chime]);

  return { ring, blocked, unblock };
}
