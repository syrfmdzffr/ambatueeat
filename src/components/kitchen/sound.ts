"use client";
// The kitchen's new-order chime: an on/off preference shared by every hook (and tab), and an
// audio element made lazily, so nothing touches Audio during render or the server prerender.
import { useCallback, useSyncExternalStore } from "react";

export const SOUND_KEY = "ambatueeat:kitchen-sound";
export const CHIME_SRC = "/audio/notification.mp3";

const listeners = new Set<() => void>();
/** Used only when localStorage cannot be written; dropped again once a write succeeds. */
let memoryPref: boolean | null = null;

function readPref(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  // Other tabs changing the preference.
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === SOUND_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): boolean {
  return memoryPref ?? readPref();
}

/** The server (and hydration) render sound on; the stored choice is applied right after. */
const getServerSnapshot = (): boolean => true;

function setSoundPref(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
    memoryPref = null;
  } catch {
    // Storage unavailable (private mode, quota): the change still applies until reload.
    memoryPref = on;
  }
  for (const fn of listeners) fn();
}

/** Whether the kitchen chime is on (default on), persisted to localStorage. */
export function useSoundPref(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const set = useCallback((v: boolean) => setSoundPref(v), []);
  return [on, set];
}

export interface Chime {
  /** Plays from the start. Rejects (e.g. NotAllowedError) when the browser refuses. */
  play(): Promise<void>;
  /** Call from a user gesture: unlocks audio (muted play, pause). Never throws or rejects. */
  prime(): void;
}

const defaultMakeAudio = (src: string): HTMLAudioElement => {
  const audio = new Audio(src);
  audio.preload = "auto";
  return audio;
};

/** A Chime backed by one HTMLAudioElement, made on first play()/prime(), never at construction. */
export function createAudioChime(
  src: string = CHIME_SRC,
  makeAudio: (src: string) => HTMLAudioElement = defaultMakeAudio,
): Chime {
  let audio: HTMLAudioElement | null = null;
  const element = () => (audio ??= makeAudio(src));

  return {
    async play() {
      const a = element();
      a.currentTime = 0;
      await a.play();
    },
    prime() {
      try {
        const a = element();
        a.muted = true;
        const settle = () => {
          a.pause();
          a.muted = false;
        };
        // Older browsers return undefined from play(); a refusal here is expected and ignored.
        Promise.resolve(a.play()).then(settle, settle);
      } catch {
        // No audio support at all: nothing to unlock.
      }
    },
  };
}
