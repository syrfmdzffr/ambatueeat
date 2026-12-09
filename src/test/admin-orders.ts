// Test helper: places orders through a store the way the diner app does, for the admin order screens.
import type { DataStore } from "@/data/store";
import type { BillShare, Order, Participant } from "@/domain/types";

export interface PlacedOrder {
  order: Order;
  diners: Participant[];
  shares: BillShare[];
}

/**
 * Opens a session at `tableId`, joins `diners` (each adds one line in turn from `itemIds`), and
 * places the order. `split` splits it (equal) and pays the first `pay` shares; `paid` pays it in one go.
 */
export async function placeOrder(
  store: DataStore,
  opts: {
    tableId?: string;
    diners?: string[];
    itemIds?: string[];
    promoCode?: string;
    split?: { pay: number };
    paid?: boolean;
  } = {},
): Promise<PlacedOrder> {
  const session = await store.openSession(opts.tableId ?? "table-1");
  const diners: Participant[] = [];
  for (const name of opts.diners ?? ["Aina"]) diners.push(await store.joinSession(session.id, name));
  const itemIds = opts.itemIds ?? ["item-nasi-lemak-ayam", "item-teh-tarik"];
  for (const [i, itemId] of itemIds.entries()) {
    await store.setCartLine(session.id, diners[i % diners.length].id, itemId, 1);
  }
  let order = await store.createOrder(session.id, opts.promoCode);
  let shares: BillShare[] = [];
  if (opts.split) {
    shares = await store.setBillShares(order.id, "equal");
    for (const share of shares.slice(0, opts.split.pay)) order = (await store.payBillShare(share.id)).order;
    shares = await store.listBillShares(order.id);
  } else if (opts.paid) {
    order = await store.markOrderPaid(order.id);
  }
  return { order, diners, shares };
}
