// Real-mode bus in the browser: listens to /api/events with EventSource.
// publish is a no-op, because the server publishes after its own writes.
// The EventSource opens on the first subscribe and closes when the last subscriber leaves.
// The URL is built when the source opens: on a diner page it carries the table's QR token
// (`/api/events?table=…`); elsewhere the staff cookie is the credential.
import { currentTableToken, eventsUrl } from "@/lib/table-scope";
import { createListenerSet, isAppEvent, type EventBus } from "./events";

/** Retry gaps after the server closes the stream for good (a 401 or 404): 5 s, doubling, at most 60 s. */
export const SSE_RETRY_MIN_MS = 5_000;
export const SSE_RETRY_MAX_MS = 60_000;

export function createSseBus(url: string | (() => string) = () => eventsUrl(currentTableToken())): EventBus {
  const listeners = createListenerSet();
  const urlNow = typeof url === "function" ? url : () => url;
  let source: EventSource | null = null;
  let sourceUrl: string | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryDelay = SSE_RETRY_MIN_MS;

  function drop(): void {
    if (!source) return;
    source.onmessage = null;
    source.onerror = null;
    source.close();
    source = null;
    sourceUrl = null;
  }

  function cancelRetry(): void {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  }

  function scheduleRetry(): void {
    if (listeners.size === 0 || retryTimer !== null) return;
    const delay = retryDelay;
    retryDelay = Math.min(retryDelay * 2, SSE_RETRY_MAX_MS);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (listeners.size > 0) open();
    }, delay);
  }

  function open(): void {
    // While a retry is pending, wait for it rather than skipping the back-off.
    if (source || retryTimer !== null) return;
    const ES = globalThis.EventSource;
    if (typeof ES !== "function") return; // server rendering or an old browser: stay silent
    const target = urlNow();
    let es: EventSource;
    try {
      es = new ES(target);
    } catch {
      return;
    }
    source = es;
    sourceUrl = target;
    es.onmessage = (ev: MessageEvent) => {
      retryDelay = SSE_RETRY_MIN_MS;
      let data: unknown;
      try {
        data = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (isAppEvent(data)) listeners.emit(data);
    };
    es.onerror = () => {
      // CONNECTING (0) or OPEN (1): the browser reconnects by itself after network errors.
      // CLOSED (2): the server refused the stream (401 or 404) and the browser gave up on it.
      if (es.readyState !== 2 || source !== es) return;
      drop();
      scheduleRetry();
    };
  }

  function closeIfIdle(): void {
    if (listeners.size > 0) return;
    cancelRetry();
    retryDelay = SSE_RETRY_MIN_MS;
    drop();
  }

  return {
    publish() {},
    subscribe(fn) {
      const off = listeners.add(fn);
      // A page that moved (say from a diner page to the kitchen) needs a stream with other rights.
      if (source && sourceUrl !== urlNow()) drop();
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
