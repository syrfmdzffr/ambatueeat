// Demo-mode bus: local listeners in this tab, plus a BroadcastChannel to other tabs.
// Touches no browser globals at import time, and works (same tab only) without BroadcastChannel,
// e.g. during server rendering or in old browsers.
import { createListenerSet, isAppEvent, type AppEvent, type EventBus } from "./events";

export interface BrowserBus extends EventBus {
  /** Closes the channel and drops all listeners. The bus delivers nothing afterwards. */
  close(): void;
}

export function createBrowserBus(channelName = "ambatueeat"): BrowserBus {
  const listeners = createListenerSet();
  let channel: BroadcastChannel | null = null;
  let closed = false;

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
      if (!closed && isAppEvent(ev.data)) listeners.emit(ev.data);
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
        ch.postMessage(e);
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
