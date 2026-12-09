// GET /api/events: streams serverBus events to the browser as Server-Sent Events.
// Runs on the Node.js runtime (the default; Cache Components forbids the `runtime` export).
// `await connection()` keeps it out of prerendering and caching: it is always per request.
// Demo mode has no server events (tabs talk over BroadcastChannel): 404 NOT_FOUND there.
import { connection } from "next/server";
import { errorResponse } from "@/data/api-route";
import { isDemoMode } from "@/lib/env";
import { serverBus } from "@/realtime/server-bus";

const PING_MS = 25_000;

export async function GET(request: Request): Promise<Response> {
  await connection();
  if (isDemoMode()) return errorResponse("NOT_FOUND");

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

      const unsubscribe = serverBus.subscribe((e) => send(`data: ${JSON.stringify(e)}\n\n`));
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
