// Shared behaviour every DataStore must have. Each store's test file calls
// runStoreContract with a factory that returns a fresh, seeded store.
// Written against the DataStore interface only, using seed facts:
// 25 items, 12 tables, RAYA10 usable, MERDEKA20 expired.
import { describe, expect, it } from "vitest";
import { calcTotals } from "@/domain/pricing";
import { splitBill } from "@/domain/split";
import type { DiningTable } from "@/domain/types";
import type { DataStore, StoreErrorCode } from "./store";

async function expectStoreError(p: Promise<unknown>, code: StoreErrorCode): Promise<void> {
  await expect(p).rejects.toMatchObject({ name: "StoreError", code });
}

const seqOf = (id: string) => Number(id.slice(2));

async function availableTables(store: DataStore): Promise<DiningTable[]> {
  const tables = (await store.listTables()).filter((t) => t.status === "Available");
  if (tables.length < 2) throw new Error("contract needs at least two Available tables in the seed");
  return tables;
}

/** Opens a session on an Available table with one participant and one line. */
async function sessionWithCart(store: DataStore, tableIndex = 0) {
  const table = (await availableTables(store))[tableIndex];
  const session = await store.openSession(table.id);
  const p = await store.joinSession(session.id, "Aina");
  const [item] = await store.listItems();
  await store.setCartLine(session.id, p.id, item.id, 3);
  return { table, session, participant: p, item };
}

async function tableStatusOf(store: DataStore, tableId: string) {
  return (await store.listTables()).find((t) => t.id === tableId)?.status;
}

/** Takes a paid order through Cooking and Ready to Served. */
async function serve(store: DataStore, orderId: string) {
  await store.updateOrderStatus(orderId, "Cooking");
  await store.updateOrderStatus(orderId, "Ready");
  return store.updateOrderStatus(orderId, "Served");
}

/** Places and pays one more order (qty 1 of `itemId`) on an open session. */
async function anotherPaidOrder(store: DataStore, sessionId: string, participantId: string, itemId: string) {
  await store.setCartLine(sessionId, participantId, itemId, 1);
  return store.markOrderPaid((await store.createOrder(sessionId)).id);
}

/** Aina and Nabil each add a line on an Available table, then place one PendingPayment order. */
async function orderForTwo(store: DataStore, tableIndex = 0) {
  const table = (await availableTables(store))[tableIndex];
  const session = await store.openSession(table.id);
  const aina = await store.joinSession(session.id, "Aina");
  const nabil = await store.joinSession(session.id, "Nabil");
  const [first, second] = await store.listItems();
  await store.setCartLine(session.id, aina.id, first.id, 1);
  await store.setCartLine(session.id, nabil.id, second.id, 2);
  const order = await store.createOrder(session.id);
  return { table, session, aina, nabil, order };
}

const sumOf = (shares: { amountSen: number }[]) => shares.reduce((s, x) => s + x.amountSen, 0);

/** Test-only data changes that no DataStore method offers. */
export interface ContractFixtures {
  /** Sets a menu item's price straight in the store's data (for free and 1-sen dishes). */
  setItemPrice(store: DataStore, itemId: string, priceSen: number): Promise<void>;
}

export function runStoreContract(name: string, make: () => Promise<DataStore>, fixtures: ContractFixtures): void {
  describe(`DataStore contract: ${name}`, () => {
    it("lists 25 items, 12 tables and 4 categories", async () => {
      const store = await make();
      expect(await store.listItems()).toHaveLength(25);
      expect(await store.listTables()).toHaveLength(12);
      expect(await store.listCategories()).toHaveLength(4);
    });

    it("finds a table by its QR token", async () => {
      const store = await make();
      const [table] = await store.listTables();
      expect(await store.getTableByToken(table.qrToken)).toEqual(table);
      expect(await store.getTableByToken("no-such-token")).toBeNull();
    });

    it("openSession twice for the same table returns the same id", async () => {
      const store = await make();
      const [table] = await availableTables(store);
      const a = await store.openSession(table.id);
      const b = await store.openSession(table.id);
      expect(b.id).toBe(a.id);
      expect(a.tableId).toBe(table.id);
      expect(a.closedAt).toBeNull();
    });

    it("throws NOT_FOUND for unknown tables, sessions and orders", async () => {
      const store = await make();
      await expectStoreError(store.openSession("no-such-table"), "NOT_FOUND");
      await expectStoreError(store.getSession("no-such-session"), "NOT_FOUND");
      await expectStoreError(store.joinSession("no-such-session", "X"), "NOT_FOUND");
      await expectStoreError(store.markOrderPaid("A-99999"), "NOT_FOUND");
      await expectStoreError(store.updateOrderStatus("A-99999", "Cooking"), "NOT_FOUND");
      expect(await store.getOrder("A-99999")).toBeNull();
    });

    it("two participants can add lines and getSession shows both", async () => {
      const store = await make();
      const [table] = await availableTables(store);
      const session = await store.openSession(table.id);
      const aina = await store.joinSession(session.id, "Aina");
      const nabil = await store.joinSession(session.id, "Nabil");
      const [first, second] = await store.listItems();
      await store.setCartLine(session.id, aina.id, first.id, 1, "Kurang pedas");
      await store.setCartLine(session.id, nabil.id, second.id, 2);

      const view = await store.getSession(session.id);
      expect(view.session.id).toBe(session.id);
      expect(view.participants.map((p) => p.displayName).sort()).toEqual(["Aina", "Nabil"]);
      expect(view.lines).toHaveLength(2);
      expect(view.lines).toContainEqual({
        sessionId: session.id,
        participantId: aina.id,
        itemId: first.id,
        qty: 1,
        remarks: "Kurang pedas",
      });
      expect(view.lines).toContainEqual({
        sessionId: session.id,
        participantId: nabil.id,
        itemId: second.id,
        qty: 2,
        remarks: "",
      });
    });

    it("setCartLine with qty 0 removes the line", async () => {
      const store = await make();
      const { session, participant, item } = await sessionWithCart(store);
      await store.setCartLine(session.id, participant.id, item.id, 5);
      let view = await store.getSession(session.id);
      expect(view.lines).toHaveLength(1);
      expect(view.lines[0].qty).toBe(5);

      await store.setCartLine(session.id, participant.id, item.id, 0);
      view = await store.getSession(session.id);
      expect(view.lines).toEqual([]);
    });

    it("createOrder on an empty cart throws EMPTY_CART", async () => {
      const store = await make();
      const [table] = await availableTables(store);
      const session = await store.openSession(table.id);
      await expectStoreError(store.createOrder(session.id), "EMPTY_CART");
    });

    it("createOrder makes a PendingPayment order with the next id and clears the cart", async () => {
      const store = await make();
      const maxSeq = Math.max(...(await store.listOrders()).map((o) => seqOf(o.id)));
      const { table, session, participant, item } = await sessionWithCart(store);

      const order = await store.createOrder(session.id);
      expect(order.id).toMatch(/^A-\d{3,}$/);
      expect(seqOf(order.id)).toBe(maxSeq + 1);
      expect(order.status).toBe("PendingPayment");
      expect(order.tableId).toBe(table.id);
      expect(order.sessionId).toBe(session.id);
      expect(order.promoId).toBeNull();
      expect(order.paidAt).toBeNull();
      expect(order.items).toEqual([
        { itemId: item.id, participantId: participant.id, qty: 3, unitPriceSen: item.priceSen, remarks: "" },
      ]);
      expect(order).toMatchObject(calcTotals([{ qty: 3, unitPriceSen: item.priceSen }], null));
      expect((await store.getSession(session.id)).lines).toEqual([]);
      expect(await store.getOrder(order.id)).toEqual(order);
    });

    it("createOrder with 'raya10' applies 10%, and 'MERDEKA20' throws PROMO_INVALID", async () => {
      const store = await make();
      expect((await store.findPromo("raya10"))?.code).toBe("RAYA10");
      expect(await store.findPromo("nope")).toBeNull();

      const expired = await sessionWithCart(store, 1);
      await expectStoreError(store.createOrder(expired.session.id, "MERDEKA20"), "PROMO_INVALID");
      await expectStoreError(store.createOrder(expired.session.id, "NOPE"), "PROMO_INVALID");
      // A refused promo leaves the cart alone.
      expect((await store.getSession(expired.session.id)).lines).toHaveLength(1);

      const { session, item } = await sessionWithCart(store, 0);
      const order = await store.createOrder(session.id, "raya10");
      const promo = await store.findPromo("RAYA10");
      expect(order.promoId).toBe(promo?.id);
      const expected = calcTotals([{ qty: 3, unitPriceSen: item.priceSen }], 10);
      expect(order).toMatchObject(expected);
      expect(order.discountSen).toBe(Math.round((3 * item.priceSen * 10) / 100));
    });

    it("createOrder then markOrderPaid gives New and the table becomes Occupied", async () => {
      const store = await make();
      const { table, session } = await sessionWithCart(store);
      const created = await store.createOrder(session.id);
      const paid = await store.markOrderPaid(created.id);
      expect(paid.status).toBe("New");
      expect(paid.paidAt).not.toBeNull();
      expect(await store.getOrder(created.id)).toEqual(paid);
      const after = (await store.listTables()).find((t) => t.id === table.id);
      expect(after?.status).toBe("Occupied");
      await expectStoreError(store.markOrderPaid(created.id), "BAD_TRANSITION");
    });

    it("rejects invalid transition", async () => {
      const store = await make();
      const { session } = await sessionWithCart(store);
      const order = await store.markOrderPaid((await store.createOrder(session.id)).id);
      await expectStoreError(store.updateOrderStatus(order.id, "Ready"), "BAD_TRANSITION");
      expect(await store.getOrder(order.id)).toEqual(order);
    });

    it("New -> Cooking -> Ready -> Served frees the table, once", async () => {
      const store = await make();
      const { table, session } = await sessionWithCart(store);
      const order = await store.markOrderPaid((await store.createOrder(session.id)).id);

      const cooking = await store.updateOrderStatus(order.id, "Cooking");
      expect(cooking.status).toBe("Cooking");
      expect(cooking.cookingAt).not.toBeNull();
      const ready = await store.updateOrderStatus(order.id, "Ready");
      expect(ready.readyAt).not.toBeNull();
      const served = await store.updateOrderStatus(order.id, "Served");
      expect(served.status).toBe("Served");
      expect(served.servedAt).not.toBeNull();

      const tableStatus = async () => (await store.listTables()).find((t) => t.id === table.id)?.status;
      expect(await tableStatus()).toBe("Available");
      expect((await store.getSession(session.id)).session.closedAt).not.toBeNull();

      await expectStoreError(store.updateOrderStatus(order.id, "Served"), "BAD_TRANSITION");
      expect(await tableStatus()).toBe("Available");
      expect(await store.getOrder(order.id)).toEqual(served);

      // The next scan starts a fresh session.
      const next = await store.openSession(table.id);
      expect(next.id).not.toBe(session.id);
    });

    it("serving one order keeps the table Occupied while another order on it is still active", async () => {
      const store = await make();
      const { table, session, participant, item } = await sessionWithCart(store);
      const first = await store.markOrderPaid((await store.createOrder(session.id)).id);
      const second = await anotherPaidOrder(store, session.id, participant.id, item.id);

      await serve(store, first.id);
      expect(await tableStatusOf(store, table.id)).toBe("Occupied");
      expect((await store.getSession(session.id)).session.closedAt).toBeNull();

      await serve(store, second.id);
      expect(await tableStatusOf(store, table.id)).toBe("Available");
      expect((await store.getSession(session.id)).session.closedAt).not.toBeNull();
    });

    it("cancelling one order keeps the table while another is active, and the last one frees it", async () => {
      const store = await make();
      const { table, session, participant, item } = await sessionWithCart(store);
      const first = await store.markOrderPaid((await store.createOrder(session.id)).id);
      const second = await anotherPaidOrder(store, session.id, participant.id, item.id);
      // An unpaid order on the same table also counts as active.
      await store.setCartLine(session.id, participant.id, item.id, 1);
      const pending = await store.createOrder(session.id);

      const cancelled = await store.updateOrderStatus(first.id, "Cancelled");
      expect(cancelled.status).toBe("Cancelled");
      expect(cancelled.cancelledAt).not.toBeNull();
      expect(await tableStatusOf(store, table.id)).toBe("Occupied");
      await store.updateOrderStatus(pending.id, "Cancelled");
      expect(await tableStatusOf(store, table.id)).toBe("Occupied");
      expect((await store.getSession(session.id)).session.closedAt).toBeNull();

      // New -> Cancelled on the last active order frees the table and closes the session.
      await store.updateOrderStatus(second.id, "Cancelled");
      expect(await tableStatusOf(store, table.id)).toBe("Available");
      expect((await store.getSession(session.id)).session.closedAt).not.toBeNull();
    });

    it("a closed session is read-only: join, cart and order throw SESSION_CLOSED", async () => {
      const store = await make();
      const { session, participant, item } = await sessionWithCart(store);
      const order = await store.markOrderPaid((await store.createOrder(session.id)).id);
      await serve(store, order.id);

      await expectStoreError(store.joinSession(session.id, "Nabil"), "SESSION_CLOSED");
      await expectStoreError(store.setCartLine(session.id, participant.id, item.id, 1), "SESSION_CLOSED");
      await expectStoreError(store.setCartLine(session.id, participant.id, item.id, 0), "SESSION_CLOSED");
      await expectStoreError(store.createOrder(session.id), "SESSION_CLOSED");
      const view = await store.getSession(session.id);
      expect(view.participants).toHaveLength(1);
      expect(view.lines).toEqual([]);
    });

    it("unavailable items cannot be added or ordered", async () => {
      const store = await make();
      const { session, participant, item } = await sessionWithCart(store);
      const [, other] = await store.listItems();

      await store.setItemAvailable(other.id, false);
      expect((await store.listItems()).find((i) => i.id === other.id)?.available).toBe(false);
      await expectStoreError(store.setCartLine(session.id, participant.id, other.id, 1), "ITEM_UNAVAILABLE");

      // An item already in the cart that sells out blocks the order and leaves the cart alone.
      await store.setItemAvailable(item.id, false);
      await expectStoreError(store.createOrder(session.id), "ITEM_UNAVAILABLE");
      expect((await store.getSession(session.id)).lines).toHaveLength(1);
      // Removing it is still allowed.
      await store.setCartLine(session.id, participant.id, item.id, 0);
      expect((await store.getSession(session.id)).lines).toEqual([]);

      await store.setItemAvailable(other.id, true);
      await store.setCartLine(session.id, participant.id, other.id, 1);
      expect((await store.createOrder(session.id)).items.map((i) => i.itemId)).toEqual([other.id]);
      await expectStoreError(store.setItemAvailable("no-such-item", false), "NOT_FOUND");
    });

    it("rejects out-of-range qty, long remarks and bad display names with BAD_REQUEST", async () => {
      const store = await make();
      const { session, participant, item } = await sessionWithCart(store);

      await store.setCartLine(session.id, participant.id, item.id, 99, "r".repeat(200));
      expect((await store.getSession(session.id)).lines[0]).toMatchObject({ qty: 99, remarks: "r".repeat(200) });
      for (const qty of [100, -1, 1.5, Number.NaN]) {
        await expectStoreError(store.setCartLine(session.id, participant.id, item.id, qty), "BAD_REQUEST");
      }
      await expectStoreError(
        store.setCartLine(session.id, participant.id, item.id, 1, "r".repeat(201)),
        "BAD_REQUEST",
      );
      expect((await store.getSession(session.id)).lines[0]).toMatchObject({ qty: 99, remarks: "r".repeat(200) });

      const named = await store.joinSession(session.id, "  Siti  ");
      expect(named.displayName).toBe("Siti");
      expect((await store.joinSession(session.id, "n".repeat(40))).displayName).toHaveLength(40);
      for (const name of ["", "   ", "n".repeat(41)]) {
        await expectStoreError(store.joinSession(session.id, name), "BAD_REQUEST");
      }
      expect((await store.getSession(session.id)).participants).toHaveLength(3);
    });

    it("listOrders filters by status, newest first", async () => {
      const store = await make();
      const a = await sessionWithCart(store, 0);
      const first = await store.markOrderPaid((await store.createOrder(a.session.id)).id);
      const b = await sessionWithCart(store, 1);
      const second = await store.markOrderPaid((await store.createOrder(b.session.id)).id);
      const pending = await store.createOrder((await sessionWithCart(store, 2)).session.id);

      const fresh = await store.listOrders({ statuses: ["New"] });
      expect(fresh.length).toBeGreaterThanOrEqual(2);
      for (const o of fresh) expect(o.status).toBe("New");
      const ids = fresh.map((o) => o.id);
      expect(ids).toContain(first.id);
      expect(ids).toContain(second.id);
      expect(ids).not.toContain(pending.id);
      for (let i = 1; i < fresh.length; i++) {
        expect(Date.parse(fresh[i - 1].createdAt)).toBeGreaterThanOrEqual(Date.parse(fresh[i].createdAt));
      }

      const all = await store.listOrders();
      for (let i = 1; i < all.length; i++) {
        expect(Date.parse(all[i - 1].createdAt)).toBeGreaterThanOrEqual(Date.parse(all[i].createdAt));
      }
      const since = await store.listOrders({ since: first.createdAt });
      for (const o of since) expect(Date.parse(o.createdAt)).toBeGreaterThanOrEqual(Date.parse(first.createdAt));
      expect(since.map((o) => o.id)).toEqual(expect.arrayContaining([first.id, second.id, pending.id]));
    });
    describe("bill shares", () => {
      it("setBillShares byItem: shares sum to totalSen and follow the cart owners", async () => {
        const store = await make();
        const { session, aina, nabil, order } = await orderForTwo(store);
        const shares = await store.setBillShares(order.id, "byItem");
        expect(shares).toHaveLength(2);
        expect(shares.map((s) => s.participantId).sort()).toEqual([aina.id, nabil.id].sort());
        for (const s of shares) {
          expect(s).toMatchObject({ orderId: order.id, method: "byItem", paidAt: null });
          expect(typeof s.id).toBe("string");
        }
        expect(sumOf(shares)).toBe(order.totalSen);
        const { participants } = await store.getSession(session.id);
        expect(shares.map(({ participantId, amountSen }) => ({ participantId, amountSen }))).toEqual(
          splitBill(order, "byItem", participants),
        );
        expect(await store.listBillShares(order.id)).toEqual(shares);
      });

      it("equal and onePays", async () => {
        const store = await make();
        const { nabil, order } = await orderForTwo(store);
        const equal = await store.setBillShares(order.id, "equal");
        expect(equal).toHaveLength(2);
        expect(sumOf(equal)).toBe(order.totalSen);
        for (const s of equal) expect(s.method).toBe("equal");

        const one = await store.setBillShares(order.id, "onePays", nabil.id);
        expect(one).toHaveLength(1);
        expect(one[0]).toMatchObject({ participantId: nabil.id, amountSen: order.totalSen, method: "onePays", paidAt: null });

        const other = await store.openSession((await availableTables(store))[1].id);
        const stranger = await store.joinSession(other.id, "Siti");
        await expectStoreError(store.setBillShares(order.id, "onePays", stranger.id), "BAD_REQUEST");
        await expectStoreError(store.setBillShares(order.id, "onePays"), "BAD_REQUEST");
        // A refused split leaves the old shares; a new one replaces them with no leftovers.
        expect(await store.listBillShares(order.id)).toEqual(one);
        const again = await store.setBillShares(order.id, "equal");
        expect(await store.listBillShares(order.id)).toEqual(again);
        expect(again.map((s) => s.id)).not.toContain(one[0].id);
      });

      it("order reaches the kitchen only when every share is paid", async () => {
        const store = await make();
        const { table, aina, nabil, order } = await orderForTwo(store);
        const before = await tableStatusOf(store, table.id);
        const shares = await store.setBillShares(order.id, "byItem");
        const ainaShare = shares.find((s) => s.participantId === aina.id)!;
        const nabilShare = shares.find((s) => s.participantId === nabil.id)!;

        const first = await store.payBillShare(ainaShare.id);
        expect(first.share).toMatchObject({ id: ainaShare.id, amountSen: ainaShare.amountSen });
        expect(first.share.paidAt).not.toBeNull();
        expect(first.order.status).toBe("PendingPayment");
        expect(first.order.paidAt).toBeNull();
        expect(await tableStatusOf(store, table.id)).toBe(before);
        expect((await store.getOrder(order.id))?.status).toBe("PendingPayment");

        const last = await store.payBillShare(nabilShare.id);
        expect(last.share.paidAt).not.toBeNull();
        expect(last.order.status).toBe("New");
        expect(last.order.paidAt).not.toBeNull();
        expect(await tableStatusOf(store, table.id)).toBe("Occupied");
        expect(await store.getOrder(order.id)).toEqual(last.order);
        expect((await store.listBillShares(order.id)).every((s) => s.paidAt !== null)).toBe(true);
      });

      it("paying a share twice throws BAD_TRANSITION and changes nothing", async () => {
        const store = await make();
        const { order } = await orderForTwo(store);
        const [share] = await store.setBillShares(order.id, "byItem");
        await store.payBillShare(share.id);
        const before = await store.listBillShares(order.id);
        const orderBefore = await store.getOrder(order.id);
        await expectStoreError(store.payBillShare(share.id), "BAD_TRANSITION");
        expect(await store.listBillShares(order.id)).toEqual(before);
        expect(await store.getOrder(order.id)).toEqual(orderBefore);
      });

      it("split is locked once a share is paid", async () => {
        const store = await make();
        const { order } = await orderForTwo(store);
        const [share] = await store.setBillShares(order.id, "byItem");
        await store.payBillShare(share.id);
        const before = await store.listBillShares(order.id);
        await expectStoreError(store.setBillShares(order.id, "equal"), "SPLIT_LOCKED");
        expect(await store.listBillShares(order.id)).toEqual(before);
      });

      it("a 0-sen share is paid at once and does not lock the split", async () => {
        const store = await make();
        const [first] = await store.listItems();
        // 1 sen (5% service rounds to 0) split equally between two: 1 + 0.
        await fixtures.setItemPrice(store, first.id, 1);
        const table = (await availableTables(store))[0];
        const session = await store.openSession(table.id);
        const aina = await store.joinSession(session.id, "Aina");
        await store.joinSession(session.id, "Nabil");
        await store.setCartLine(session.id, aina.id, first.id, 1);
        const order = await store.createOrder(session.id);
        expect(order.totalSen).toBe(1);

        const shares = await store.setBillShares(order.id, "equal");
        expect(shares.map((s) => s.amountSen)).toEqual([1, 0]);
        expect(shares[0].paidAt).toBeNull();
        expect(shares[1].paidAt).not.toBeNull();
        expect(await store.listBillShares(order.id)).toEqual(shares);
        expect((await store.getOrder(order.id))?.status).toBe("PendingPayment");
        await expectStoreError(store.payBillShare(shares[1].id), "BAD_TRANSITION");

        // Only a share someone actually paid locks the split.
        const again = await store.setBillShares(order.id, "byItem");
        expect(again).toEqual([expect.objectContaining({ participantId: aina.id, amountSen: 1, paidAt: null })]);
        const last = await store.payBillShare(again[0].id);
        expect(last.order.status).toBe("New");
      });

      it("an order totalling 0 goes to the kitchen when it is split", async () => {
        const store = await make();
        const [first] = await store.listItems();
        await fixtures.setItemPrice(store, first.id, 0);
        const table = (await availableTables(store))[0];
        const session = await store.openSession(table.id);
        const aina = await store.joinSession(session.id, "Aina");
        await store.joinSession(session.id, "Nabil");
        await store.setCartLine(session.id, aina.id, first.id, 2);
        const order = await store.createOrder(session.id);
        expect(order.totalSen).toBe(0);

        const shares = await store.setBillShares(order.id, "equal");
        expect(shares.map((s) => s.amountSen)).toEqual([0, 0]);
        for (const s of shares) expect(s.paidAt).not.toBeNull();
        const after = await store.getOrder(order.id);
        expect(after?.status).toBe("New");
        expect(after?.paidAt).not.toBeNull();
        expect(await tableStatusOf(store, table.id)).toBe("Occupied");
      });

      it("markOrderPaid refuses an order with unpaid shares", async () => {
        const store = await make();
        const { order } = await orderForTwo(store);
        await store.setBillShares(order.id, "equal");
        await expectStoreError(store.markOrderPaid(order.id), "SHARES_UNPAID");
        // The staff status route cannot skip the shares either.
        await expectStoreError(store.updateOrderStatus(order.id, "New"), "SHARES_UNPAID");
        expect((await store.getOrder(order.id))?.status).toBe("PendingPayment");
        // Cancelling stays possible.
        expect((await store.updateOrderStatus(order.id, "Cancelled")).status).toBe("Cancelled");
      });

      it("setBillShares on a paid order throws BAD_TRANSITION", async () => {
        const store = await make();
        const { order } = await orderForTwo(store);
        await store.markOrderPaid(order.id);
        await expectStoreError(store.setBillShares(order.id, "equal"), "BAD_TRANSITION");
        expect(await store.listBillShares(order.id)).toEqual([]);

        await expectStoreError(store.setBillShares("A-99999", "equal"), "NOT_FOUND");
        await expectStoreError(store.listBillShares("A-99999"), "NOT_FOUND");
        await expectStoreError(store.payBillShare("no-such-share"), "NOT_FOUND");
      });

      it("listOrders filters by sessionId", async () => {
        const store = await make();
        const a = await sessionWithCart(store, 0);
        const firstA = await store.createOrder(a.session.id);
        const secondA = await anotherPaidOrder(store, a.session.id, a.participant.id, a.item.id);
        const b = await sessionWithCart(store, 1);
        const onlyB = await store.createOrder(b.session.id);

        const listA = await store.listOrders({ sessionId: a.session.id });
        expect(listA.map((o) => o.id)).toEqual([secondA.id, firstA.id]);
        for (const o of listA) expect(o.sessionId).toBe(a.session.id);
        const listB = await store.listOrders({ sessionId: b.session.id });
        expect(listB.map((o) => o.id)).toEqual([onlyB.id]);
        expect(await store.listOrders({ sessionId: b.session.id, statuses: ["New"] })).toEqual([]);
        expect(await store.listOrders({ sessionId: "no-such-session" })).toEqual([]);
      });
    });

    it("one line per participant and item: re-adding updates qty and remarks", async () => {
      const store = await make();
      const { session, participant, item } = await sessionWithCart(store);
      await store.setCartLine(session.id, participant.id, item.id, 1, "no egg");
      await store.setCartLine(session.id, participant.id, item.id, 2, "extra spicy");
      const { lines } = await store.getSession(session.id);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ qty: 2, remarks: "extra spicy" });
    });
  });
}
