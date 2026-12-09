// Server-only: the real-mode DataStore used by the /api route handlers.
// Prisma (and the native SQLite driver) is loaded on first call, never at import time,
// so demo mode and `next build` without DATABASE_URL never touch it.
import type { BillShare } from "@/domain/types";
import type { DataStore } from "./store";

/**
 * Payment references kept next to a bill share. Server-only and implemented by PrismaStore alone:
 * the browser never sees a bill code, and it is not part of DataStore.
 */
export interface PaymentRefStore {
  getBillShare(shareId: string): Promise<(BillShare & { billCode: string | null }) | null>;
  /**
   * Saves the share's bill code unless it already has one, and returns the code the share now has
   * (the earlier one when another request saved first). NOT_FOUND for an unknown share. A bill code
   * belongs to one share (unique). A share with a bill code locks the split (setBillShares throws
   * SPLIT_LOCKED): this lock exists in real mode only, since BrowserStore has no bill codes.
   */
  setShareBillCode(shareId: string, billCode: string): Promise<string>;
  findShareByBillCode(billCode: string): Promise<BillShare | null>;
}

export type ServerStore = DataStore & PaymentRefStore;

const cache = globalThis as unknown as { __ambatueeatServerStore?: Promise<ServerStore> };

async function createServerStore(): Promise<ServerStore> {
  const [{ getPrisma }, { PrismaStore }] = await Promise.all([
    import("./prisma-client"),
    import("./prisma-store"),
  ]);
  return new PrismaStore(getPrisma());
}

/** A process-wide PrismaStore on DATABASE_URL. Call only from route handlers, in real mode. */
export function getServerStore(): Promise<ServerStore> {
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
