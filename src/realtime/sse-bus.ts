// Real-mode bus in the browser: listens to /api/events with EventSource.
// publish is a no-op, because the server publishes after its own writes.
// The EventSource opens on the first subscribe and closes when the last subscriber leaves.
import { createListenerSet, isAppEvent, type EventBus } from "./events";

export function createSseBus(url = "/api/events"): EventBus {
  const listeners = createListenerSet();
  let source: EventSource | null = null;

  function open(): void {
    if (source) return;
    const ES = globalThis.EventSource;
    if (typeof ES !== "function") return; // server rendering or an old browser: stay silent
    try {
      source = new ES(url);
    } catch {
      source = null;
      return;
    }
    // EventSource reconnects by itself after network errors.
    source.onmessage = (ev: MessageEvent) => {
      let data: unknown;
      try {
        data = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (isAppEvent(data)) listeners.emit(data);
    };
  }

  function closeIfIdle(): void {
    if (listeners.size > 0 || !source) return;
    source.onmessage = null;
    source.close();
    source = null;
  }

  return {
    publish() {},
    subscribe(fn) {
      const off = listeners.add(fn);
      open();
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        off();
        closeIfIdle();
      };
    },
  };
}
