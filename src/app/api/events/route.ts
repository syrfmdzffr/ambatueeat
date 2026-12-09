// GET /api/events: streams serverBus events to the browser as Server-Sent Events.
// Runs on the Node.js runtime (the default; Cache Components forbids the `runtime` export).
// `await connection()` keeps it out of prerendering and caching: it is always per request.
// Demo mode has no server events (tabs talk over BroadcastChannel): 404 NOT_FOUND there.
//
// Who sees what (decided before the stream opens):
// - a signed-in staff member (any role) gets the staff scope: every event;
// - otherwise `?table=<qrToken>` naming a non-archived table gets that table's scope: its own
//   order.changed, cart.changed and bill.changed for its own sessions, and catalog.changed
//   (createEventFilter in src/realtime/event-scope.ts);
// - neither answers 401 UNAUTHENTICATED; an unknown or archived token 404 NOT_FOUND.
// Events go through the filter on one promise chain per stream, so they arrive in publish order.
import { connection } from "next/server";
import { readStaff } from "@/auth/staff-session";
import { errorResponse } from "@/data/api-route";
import { getServerStore, type ServerStore } from "@/data/server-store";
import { isDemoMode, sessionSecret } from "@/lib/env";
import { TABLE_PARAM } from "@/lib/table-scope";
import { createEventFilter, type EventScope } from "@/realtime/event-scope";
import { serverBus } from "@/realtime/server-bus";

/** The stream's scope, or the error to answer with. */
async function resolveScope(request: Request, store: ServerStore): Promise<EventScope | Response> {
  const staff = await readStaff(request, store, sessionSecret(), new Date());
  if (staff) return { kind: "staff" };
  const token = new URL(request.url).searchParams.get(TABLE_PARAM);
  if (token === null || token === "") return errorResponse("UNAUTHENTICATED");
  const table = await store.getTableByToken(token);
  if (!table) return errorResponse("NOT_FOUND");
  return { kind: "table", tableId: table.id };
}

const PING_MS = 25_000;

export async function GET(request: Request): Promise<Response> {
  await connection();
  if (isDemoMode()) return errorResponse("NOT_FOUND");

  let store: ServerStore;
  let scope: EventScope | Response;
  try {
    store = await getServerStore();
    scope = await resolveScope(request, store);
  } catch (e) {
    console.error("[events] could not resolve the stream's scope", e);
    return errorResponse("INTERNAL");
  }
  if (scope instanceof Response) return scope;
  const allow = createEventFilter(scope, (id) => store.sessionTableId(id));

  const encoder = new TextEncoder();
  const { signal } = request;
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let done = false;
      const send = (chunk: string) => {
        if (done) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // The stream was closed under us; stop listening.
          cleanup();
        }
      };

      // One chain per stream: a slow session lookup never lets a later event overtake it.
      let chain: Promise<void> = Promise.resolve();
      const unsubscribe = serverBus.subscribe((e) => {
        chain = chain.then(async () => {
          let ok = false;
          try {
            ok = await allow(e);
          } catch {
            ok = false;
          }
          if (ok) send(`data: ${JSON.stringify(e)}\n\n`);
        });
      });
      // Comment lines keep proxies and load balancers from timing out an idle stream.
      const ping = setInterval(() => send(": ping\n\n"), PING_MS);

      const onAbort = () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed or cancelled
        }
      };

      cleanup = () => {
        if (done) return;
        done = true;
        clearInterval(ping);
        unsubscribe();
        signal.removeEventListener("abort", onAbort);
      };

      send(": connected\n\n");
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
