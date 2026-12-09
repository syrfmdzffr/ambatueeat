// Demo-mode bus: local listeners in this tab, plus a BroadcastChannel to other tabs.
// Touches no browser globals at import time, and works (same tab only) without BroadcastChannel,
// e.g. during server rendering or in old browsers.
//
// Chrome can deliver a BroadcastChannel message before the sender's localStorage write has
// reached this tab, so a listener that reloads from the store would read the old state and miss
// the change. With `storageKey`, each post carries a fingerprint of the sender's stored value,
// and a remote event is held until this tab's copy matches (checked again on every `storage`
// event), or until `waitMs` passes. Held events are delivered in the order they were sent.
import { createListenerSet, isAppEvent, type AppEvent, type EventBus } from "./events";

export interface BrowserBus extends EventBus {
  /** Closes the channel and drops all listeners. The bus delivers nothing afterwards. */
  close(): void;
}

export interface BrowserBusOptions {
  /** The localStorage key the store writes before each publish. Without it, events are not held. */
  storageKey?: string;
  /** The Storage to read; defaults to localStorage when available. */
  storage?: Storage | null;
  /** Longest a remote event is held waiting for storage. */
  waitMs?: number;
}

interface Envelope {
  ambatueeatBus: 1;
  event: AppEvent;
  /** Fingerprint of the sender's stored value at publish time; null when it had none to read. */
  stamp: string | null;
}

function isEnvelope(v: unknown): v is Envelope {
  if (typeof v !== "object" || v === null) return false;
  const e = v as Record<string, unknown>;
  return e.ambatueeatBus === 1 && isAppEvent(e.event) && (e.stamp === null || typeof e.stamp === "string");
}

/** Length plus a 32-bit FNV-1a hash: cheap, and enough to tell one write from the next. */
function fingerprint(raw: string | null): string {
  if (raw === null) return "none";
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${raw.length}:${(h >>> 0).toString(36)}`;
}

function defaultStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

export function createBrowserBus(channelName = "ambatueeat", opts: BrowserBusOptions = {}): BrowserBus {
  const listeners = createListenerSet();
  const { storageKey, waitMs = 1000 } = opts;
  let channel: BroadcastChannel | null = null;
  let closed = false;
  /** Remote events waiting for this tab's storage to catch up, oldest first. */
  let held: Envelope[] = [];
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let storageListening = false;

  function storage(): Storage | null {
    return opts.storage === undefined ? defaultStorage() : opts.storage;
  }

  /** The fingerprint of the stored value, or null when there is no key or storage to read. */
  function currentStamp(): string | null {
    if (storageKey === undefined) return null;
    const s = storage();
    if (!s) return null;
    try {
      return fingerprint(s.getItem(storageKey));
    } catch {
      return null;
    }
  }

  function deliver(upTo: number): void {
    const ready = held.slice(0, upTo);
    held = held.slice(upTo);
    if (held.length === 0 && holdTimer !== null) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    for (const env of ready) if (!closed) listeners.emit(env.event);
  }

  /** Delivers every held event up to the newest one whose write this tab can now see. */
  function release(): void {
    if (held.length === 0) return;
    const now = currentStamp();
    let upTo = 0;
    held.forEach((env, i) => {
      if (env.stamp === null || now === null || env.stamp === now) upTo = i + 1;
    });
    if (upTo > 0) deliver(upTo);
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === storageKey) release();
  };

  function hold(env: Envelope): void {
    held.push(env);
    if (!storageListening && typeof globalThis.addEventListener === "function") {
      globalThis.addEventListener("storage", onStorage as EventListener);
      storageListening = true;
    }
    release();
    if (held.length > 0 && holdTimer === null) {
      // Storage never caught up (or its event was missed): deliver anyway rather than never.
      holdTimer = setTimeout(() => {
        holdTimer = null;
        deliver(held.length);
      }, waitMs);
    }
  }

  /** Opens the channel on first use. Returns null when BroadcastChannel is missing or refuses. */
  function ensureChannel(): BroadcastChannel | null {
    if (channel || closed) return channel;
    const BC = globalThis.BroadcastChannel;
    if (typeof BC !== "function") return null;
    try {
      channel = new BC(channelName);
    } catch {
      return null;
    }
    // A BroadcastChannel never receives its own posts, so these are always from other tabs
    // (or other bus instances): local delivery for our own publishes happens once, in publish().
    channel.onmessage = (ev: MessageEvent) => {
      if (closed) return;
      if (isEnvelope(ev.data)) hold(ev.data);
      else if (isAppEvent(ev.data)) listeners.emit(ev.data);
    };
    return channel;
  }

  return {
    publish(e: AppEvent) {
      if (closed) return;
      listeners.emit(e);
      const ch = ensureChannel();
      if (!ch) return;
      try {
        const env: Envelope = { ambatueeatBus: 1, event: e, stamp: currentStamp() };
        ch.postMessage(env);
      } catch (err) {
        // DataCloneError or a channel closed underneath us: this tab already got the event.
        console.error("[realtime] broadcast failed", err);
      }
    },

    subscribe(fn) {
      if (closed) return () => {};
      const off = listeners.add(fn);
      ensureChannel(); // start hearing other tabs
      return off;
    },

    close() {
      if (closed) return;
      closed = true;
      listeners.clear();
      held = [];
      if (holdTimer !== null) clearTimeout(holdTimer);
      holdTimer = null;
      if (storageListening) globalThis.removeEventListener("storage", onStorage as EventListener);
      storageListening = false;
      if (channel) {
        channel.onmessage = null;
        try {
          channel.close();
        } catch {
          // already closed
        }
        channel = null;
      }
    },
  };
}
