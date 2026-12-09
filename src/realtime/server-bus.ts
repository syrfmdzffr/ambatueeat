// Real-mode bus on the server. Server-only (uses node:events).
// One per process: cached on globalThis so dev hot reloads, and route bundles that each
// include their own copy of this module, all share the same emitter.
import { EventEmitter } from "node:events";
import type { AppEvent, AppEventListener, EventBus } from "./events";

const EVENT = "event";

export interface ServerBus extends EventBus {
  /** Number of live subscribers (open SSE streams and others). */
  subscriberCount(): number;
}

function createServerBus(): ServerBus {
  const emitter = new EventEmitter();
  // Every open /api/events stream is a listener; there is no sensible fixed cap.
  emitter.setMaxListeners(0);

  return {
    publish(e: AppEvent) {
      emitter.emit(EVENT, e);
    },
    subscribe(fn: AppEventListener) {
      // EventEmitter.emit rethrows listener errors, which would surface in the store
      // after a committed write; isolate each listener instead.
      const wrapped = (e: AppEvent) => {
        try {
          fn(e);
        } catch (err) {
          console.error("[realtime] event listener failed", err);
        }
      };
      emitter.on(EVENT, wrapped);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        emitter.off(EVENT, wrapped);
      };
    },
    subscriberCount() {
      return emitter.listenerCount(EVENT);
    },
  };
}

const cache = globalThis as unknown as { __ambatueeatServerBus?: ServerBus };

export const serverBus: ServerBus = (cache.__ambatueeatServerBus ??= createServerBus());
