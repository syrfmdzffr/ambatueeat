// Server-only: the real-mode DataStore used by the /api route handlers.
// Prisma (and the native SQLite driver) is loaded on first call, never at import time,
// so demo mode and `next build` without DATABASE_URL never touch it.
import type { DataStore } from "./store";

const cache = globalThis as unknown as { __ambatueeatServerStore?: Promise<DataStore> };

async function createServerStore(): Promise<DataStore> {
  const [{ getPrisma }, { PrismaStore }] = await Promise.all([
    import("./prisma-client"),
    import("./prisma-store"),
  ]);
  return new PrismaStore(getPrisma());
}

/** A process-wide PrismaStore on DATABASE_URL. Call only from route handlers, in real mode. */
export function getServerStore(): Promise<DataStore> {
  if (!cache.__ambatueeatServerStore) {
    const pending = createServerStore();
    cache.__ambatueeatServerStore = pending;
    // A failed start (e.g. missing DATABASE_URL) is retried on the next request.
    pending.catch(() => {
      if (cache.__ambatueeatServerStore === pending) delete cache.__ambatueeatServerStore;
    });
  }
  return cache.__ambatueeatServerStore;
}
