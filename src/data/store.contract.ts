// Shared behaviour every DataStore must have. Each store's test file calls
// runStoreContract with a factory that returns a fresh, seeded store.
// Written against the DataStore interface only, using seed facts:
// 25 items, 12 tables, RAYA10 usable, MERDEKA20 expired.
import { describe, expect, it } from "vitest";
import { calcTotals } from "@/domain/pricing";
import { splitBill } from "@/domain/split";
import { itemInputOf, type ItemInput, type PromotionInput } from "@/domain/admin-input";
import { computeInsights } from "@/domain/insights";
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
  /**
   * The store's clock as of now. Clocks may move on between reads, so the contract only uses it
   * to bound the instant a store read its own clock.
   */
  now(): Date;
}

export interface ContractOptions {
  /** Temporary: skips the insights cases for a store that does not have the aggregates yet. */
  skipInsights?: boolean;
}

/** A valid new dish in the seed's Rice category. */
const newItem = (patch: Partial<ItemInput> = {}): ItemInput => ({
  categoryId: "cat-nasi",
  nameEn: "Nasi Kerabu",
  nameBm: "Nasi Kerabu",
  descEn: "Blue rice with herbs",
  descBm: "Nasi biru dengan ulam",
  priceSen: 1490,
  imageUrl: "https://example.my/kerabu.jpg",
  halal: true,
  spiceLevel: 1,
  allergens: ["fish"],
  prepTargetMin: 12,
  available: true,
  ...patch,
});

/** A promotion open from 2020 to 2099, so it is usable whatever the store's clock says. */
const newPromo = (patch: Partial<PromotionInput> = {}): PromotionInput => ({
  code: "EID15",
  percent: 15,
  validFrom: "2020-01-01T00:00:00.000Z",
  validTo: "2099-12-31T00:00:00.000Z",
  active: true,
  ...patch,
});

export function runStoreContract(
  name: string,
  make: () => Promise<DataStore>,
  fixtures: ContractFixtures,
  options: ContractOptions = {},
): void {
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

    describe("admin", () => {
      it("categories: create, update and list in sort order", async () => {
        const store = await make();
        const created = await store.createCategory({ nameEn: " Desserts ", nameBm: "Pencuci mulut", sortOrder: 5 });
        expect(created).toMatchObject({ nameEn: "Desserts", nameBm: "Pencuci mulut", sortOrder: 5 });
        expect(typeof created.id).toBe("string");
        let list = await store.listCategories();
        expect(list.at(-1)).toEqual(created);
        for (let i = 1; i < list.length; i++) expect(list[i - 1].sortOrder).toBeLessThanOrEqual(list[i].sortOrder);

        const updated = await store.updateCategory(created.id, { nameEn: "Sweets", nameBm: "Manisan", sortOrder: 0 });
        expect(updated).toEqual({ id: created.id, nameEn: "Sweets", nameBm: "Manisan", sortOrder: 0 });
        list = await store.listCategories();
        expect(list[0]).toEqual(updated);

        await expectStoreError(store.createCategory({ nameEn: "", nameBm: "X", sortOrder: 1 }), "BAD_REQUEST");
        await expectStoreError(store.updateCategory(created.id, { nameEn: "X", nameBm: "X", sortOrder: -1 }), "BAD_REQUEST");
        await expectStoreError(store.updateCategory("no-such-cat", { nameEn: "X", nameBm: "X", sortOrder: 1 }), "NOT_FOUND");
        expect((await store.listCategories()).find((c) => c.id === created.id)).toEqual(updated);
      });

      it("a category with items and a used promotion cannot be deleted", async () => {
        const store = await make();
        const [seedCategory] = await store.listCategories();
        await expectStoreError(store.deleteCategory(seedCategory.id), "IN_USE");
        expect((await store.listCategories()).map((c) => c.id)).toContain(seedCategory.id);

        const { session } = await sessionWithCart(store);
        await store.createOrder(session.id, "raya10");
        await expectStoreError(store.deletePromotion("promo-raya10"), "IN_USE");
        expect(await store.findPromo("RAYA10")).not.toBeNull();

        const category = await store.createCategory({ nameEn: "Desserts", nameBm: "Pencuci mulut", sortOrder: 5 });
        await store.deleteCategory(category.id);
        expect((await store.listCategories()).map((c) => c.id)).not.toContain(category.id);
        const promo = await store.createPromotion(newPromo());
        await store.deletePromotion(promo.id);
        expect(await store.findPromo("EID15")).toBeNull();
        await expectStoreError(store.deleteCategory("no-such-cat"), "NOT_FOUND");
        await expectStoreError(store.deletePromotion("no-such-promo"), "NOT_FOUND");
      });

      it("items: create validates and round-trips", async () => {
        const store = await make();
        const input = newItem({ nameEn: "  Nasi Kerabu  ", allergens: ["fish", "egg", "fish"] });
        const item = await store.createItem(input);
        expect(item.id).toMatch(/^item-nasi-kerabu/);
        expect(item).toEqual({ ...newItem({ allergens: ["egg", "fish"] }), id: item.id, archived: false });
        expect((await store.listItems()).find((i) => i.id === item.id)).toEqual(item);
        // A second dish with the same name gets its own id.
        const twin = await store.createItem(newItem());
        expect(twin.id).not.toBe(item.id);
        expect(twin.id).toMatch(/^item-nasi-kerabu-\d+$/);

        await expectStoreError(store.createItem(newItem({ priceSen: 0 })), "BAD_REQUEST");
        await expectStoreError(store.createItem(newItem({ categoryId: "no-such-cat" })), "BAD_REQUEST");
        await expectStoreError(store.createItem(newItem({ imageUrl: "javascript:alert(1)" })), "BAD_REQUEST");
        await expectStoreError(store.updateItem("no-such-item", newItem()), "NOT_FOUND");
        await expectStoreError(store.updateItem(item.id, newItem({ categoryId: "no-such-cat" })), "BAD_REQUEST");

        const updated = await store.updateItem(item.id, newItem({ priceSen: 1590, imageUrl: "" }));
        expect(updated).toMatchObject({ id: item.id, priceSen: 1590, imageUrl: null, archived: false });
        const table = (await availableTables(store))[0];
        const session = await store.openSession(table.id);
        const p = await store.joinSession(session.id, "Aina");
        await store.setCartLine(session.id, p.id, item.id, 2);
        const order = await store.createOrder(session.id);
        expect(order.items).toEqual([
          { itemId: item.id, participantId: p.id, qty: 2, unitPriceSen: 1590, remarks: "" },
        ]);
      });

      it("deleting an item used in past orders archives it and keeps history names", async () => {
        const store = await make();
        const [served] = await store.listOrders({ statuses: ["Served"] });
        const itemId = served.items[0].itemId;
        expect(await store.deleteItem(itemId)).toEqual({ archived: true });

        const item = (await store.listItems()).find((i) => i.id === itemId);
        expect(item).toMatchObject({ archived: true, available: false });
        expect((await store.getOrder(served.id))?.items.map((i) => i.itemId)).toContain(itemId);

        const table = (await availableTables(store))[0];
        const session = await store.openSession(table.id);
        const p = await store.joinSession(session.id, "Aina");
        await expectStoreError(store.setCartLine(session.id, p.id, itemId, 1), "ITEM_UNAVAILABLE");
        await expectStoreError(store.updateItem(itemId, itemInputOf(item!)), "BAD_REQUEST");
        await expectStoreError(store.setItemAvailable(itemId, true), "BAD_REQUEST");
        await expectStoreError(store.deleteItem("no-such-item"), "NOT_FOUND");
      });

      it("deleting an unused item removes it and its cart lines", async () => {
        const store = await make();
        const item = await store.createItem(newItem());
        const { session, participant, item: other } = await sessionWithCart(store);
        await store.setCartLine(session.id, participant.id, item.id, 1);
        expect((await store.getSession(session.id)).lines).toHaveLength(2);

        expect(await store.deleteItem(item.id)).toEqual({ archived: false });
        expect((await store.listItems()).map((i) => i.id)).not.toContain(item.id);
        expect((await store.getSession(session.id)).lines.map((l) => l.itemId)).toEqual([other.id]);
      });

      it("tables: create, rename and duplicate names", async () => {
        const store = await make();
        const table = await store.createTable({ name: " Patio 1 " });
        expect(table).toMatchObject({ name: "Patio 1", status: "Available", archived: false });
        expect(table.qrToken).toMatch(/^[a-z0-9]{10}$/);
        expect(await store.getTableByToken(table.qrToken)).toEqual(table);
        expect(await store.listTables()).toContainEqual(table);

        await expectStoreError(store.createTable({ name: "table 3" }), "DUPLICATE");
        await expectStoreError(store.createTable({ name: "" }), "BAD_REQUEST");
        await expectStoreError(store.updateTable(table.id, { name: "TABLE 3" }), "DUPLICATE");

        const renamed = await store.updateTable(table.id, { name: "Patio One" });
        expect(renamed).toEqual({ ...table, name: "Patio One" });
        // Changing only the case of its own name is not a clash.
        expect((await store.updateTable(table.id, { name: "PATIO ONE" })).name).toBe("PATIO ONE");
        await expectStoreError(store.updateTable("no-such-table", { name: "X" }), "NOT_FOUND");
      });

      it("an occupied table cannot be deleted or re-tokened", async () => {
        const store = await make();
        const { table, session } = await sessionWithCart(store, 0);
        await store.markOrderPaid((await store.createOrder(session.id)).id);
        const waiting = (await availableTables(store))[0];
        await store.openSession(waiting.id);

        for (const t of [table, waiting]) {
          await expectStoreError(store.deleteTable(t.id), "TABLE_OCCUPIED");
          await expectStoreError(store.regenerateTableToken(t.id), "TABLE_OCCUPIED");
          expect((await store.getTableByToken(t.qrToken))?.id).toBe(t.id);
        }
      });

      it("regenerating a token retires the old one", async () => {
        const store = await make();
        const [table] = await availableTables(store);
        const fresh = await store.regenerateTableToken(table.id);
        expect(fresh).toMatchObject({ id: table.id, name: table.name });
        expect(fresh.qrToken).toMatch(/^[a-z0-9]{10}$/);
        expect(fresh.qrToken).not.toBe(table.qrToken);
        expect(await store.getTableByToken(fresh.qrToken)).toEqual(fresh);
        expect(await store.getTableByToken(table.qrToken)).toBeNull();
        await expectStoreError(store.regenerateTableToken("no-such-table"), "NOT_FOUND");
      });

      it("deleting a table with history archives it and retires its token", async () => {
        const store = await make();
        const served = await store.listOrders({ statuses: ["Served"] });
        const available = new Set((await availableTables(store)).map((t) => t.id));
        const tableId = served.find((o) => available.has(o.tableId))!.tableId;
        const table = (await store.listTables()).find((t) => t.id === tableId)!;

        expect(await store.deleteTable(tableId)).toEqual({ archived: true });
        expect(await store.getTableByToken(table.qrToken)).toBeNull();
        await expectStoreError(store.openSession(tableId), "NOT_FOUND");
        await expectStoreError(store.updateTable(tableId, { name: "Back again" }), "NOT_FOUND");
        await expectStoreError(store.regenerateTableToken(tableId), "NOT_FOUND");
        expect((await store.listTables()).find((t) => t.id === tableId)?.archived).toBe(true);
        const history = await store.listOrders({ statuses: ["Served"] });
        expect(history.filter((o) => o.tableId === tableId).length).toBe(served.filter((o) => o.tableId === tableId).length);
        // Its name is free again.
        expect((await store.createTable({ name: table.name })).name).toBe(table.name);

        const unused = await store.createTable({ name: "Patio 1" });
        expect(await store.deleteTable(unused.id)).toEqual({ archived: false });
        expect((await store.listTables()).map((t) => t.id)).not.toContain(unused.id);
        await expectStoreError(store.deleteTable("no-such-table"), "NOT_FOUND");
      });

      it("promotions: CRUD with normalised codes", async () => {
        const store = await make();
        const promo = await store.createPromotion(newPromo({ code: " eid15 " }));
        expect(promo).toMatchObject({ code: "EID15", percent: 15, active: true });
        expect(await store.findPromo("Eid15")).toEqual(promo);
        const codes = (await store.listPromotions()).map((p) => p.code);
        expect(codes).toEqual([...codes].sort());
        expect(codes).toContain("EID15");

        await expectStoreError(store.createPromotion(newPromo({ code: "raya10" })), "DUPLICATE");
        await expectStoreError(store.updatePromotion(promo.id, newPromo({ code: "RAYA10" })), "DUPLICATE");
        await expectStoreError(store.createPromotion(newPromo({ code: "NEW1", percent: 0 })), "BAD_REQUEST");
        await expectStoreError(store.updatePromotion("no-such-promo", newPromo()), "NOT_FOUND");

        const off = await store.updatePromotion(promo.id, newPromo({ active: false }));
        expect(off).toEqual({ ...promo, active: false });
        const { session } = await sessionWithCart(store);
        await expectStoreError(store.createOrder(session.id, "EID15"), "PROMO_INVALID");
      });

      it("staff: CRUD and the last Owner", async () => {
        const store = await make();
        const staff = await store.listEmployees();
        expect(staff).toHaveLength(4);
        expect(staff[0].id).toBe("emp-asyraf");

        const siti = await store.createEmployee({ name: " Siti ", role: "PartTime", type: "PartTime", hourlyRateSen: 1200 });
        expect(siti).toEqual({ id: siti.id, name: "Siti", role: "PartTime", type: "PartTime", hourlyRateSen: 1200 });
        expect(siti.id).toMatch(/^emp-siti/);
        expect(await store.listEmployees()).toContainEqual(siti);
        await expectStoreError(
          store.createEmployee({ name: "Siti", role: "PartTime", type: "FullTime", hourlyRateSen: null }),
          "BAD_REQUEST",
        );

        const asyraf = staff[0];
        const demoted = { name: asyraf.name, role: "FullTime" as const, type: "FullTime" as const, hourlyRateSen: null };
        await expectStoreError(store.updateEmployee(asyraf.id, demoted), "LAST_OWNER");
        await expectStoreError(store.deleteEmployee(asyraf.id), "LAST_OWNER");
        expect((await store.listEmployees())[0]).toEqual(asyraf);

        await store.updateEmployee("emp-zahid", { name: "Zahid", role: "Owner", type: "FullTime", hourlyRateSen: null });
        expect((await store.updateEmployee(asyraf.id, demoted)).role).toBe("FullTime");
        expect((await store.listEmployees())[0].id).toBe("emp-zahid");

        await store.deleteEmployee(siti.id);
        expect((await store.listEmployees()).map((e) => e.id)).not.toContain(siti.id);
        await expectStoreError(store.deleteEmployee("no-such-emp"), "NOT_FOUND");
        await expectStoreError(store.updateEmployee("no-such-emp", demoted), "NOT_FOUND");
      });

      it("pageOrders pages newest first with a total; until is exclusive", async () => {
        const store = await make();
        const filter = { statuses: ["Served" as const] };
        const all = await store.listOrders(filter);
        expect(all.length).toBeGreaterThan(40);
        const first = await store.pageOrders(filter, { offset: 0, limit: 20 });
        const second = await store.pageOrders(filter, { offset: 20, limit: 20 });
        expect(first.total).toBe(all.length);
        expect(second.total).toBe(all.length);
        expect([...first.orders, ...second.orders]).toEqual(all.slice(0, 40));
        const beyond = await store.pageOrders(filter, { offset: all.length, limit: 20 });
        expect(beyond).toEqual({ orders: [], total: all.length });

        const newest = all[0];
        const until = { ...filter, until: newest.createdAt };
        const before = await store.listOrders(until);
        expect(before.map((o) => o.id)).not.toContain(newest.id);
        for (const o of before) expect(Date.parse(o.createdAt)).toBeLessThan(Date.parse(newest.createdAt));
        expect((await store.pageOrders(until, { offset: 0, limit: 100 })).orders.map((o) => o.id)).not.toContain(
          newest.id,
        );
        expect(await store.listOrders({ until: "not a date" })).toEqual([]);

        for (const page of [
          { offset: 0, limit: 0 },
          { offset: 0, limit: 101 },
          { offset: -1, limit: 20 },
          { offset: 1.5, limit: 20 },
        ]) {
          await expectStoreError(store.pageOrders(filter, page), "BAD_REQUEST");
        }
      });
    });

    (options.skipInsights ? describe.skip : describe)("insights", () => {
      it("getInsights refuses an invalid range", async () => {
        const store = await make();
        await expectStoreError(store.getInsights({ from: "2026-12-09", to: "2026-12-01" }), "BAD_REQUEST");
      });

      it("a newly paid order shows in today's KPIs", async () => {
        const store = await make();
        const before = (await store.getInsights({ preset: "today" })).kpis;
        const { session } = await sessionWithCart(store);
        const order = await store.markOrderPaid((await store.createOrder(session.id)).id);
        await serve(store, order.id);
        const after = (await store.getInsights({ preset: "today" })).kpis;
        expect(after.orders).toBe(before.orders + 1);
        expect(after.salesSen).toBe(before.salesSen + order.totalSen);
      });

      it("a cancelled order is not a sale", async () => {
        const store = await make();
        const before = (await store.getInsights({ preset: "today" })).kpis;
        const { session } = await sessionWithCart(store);
        const order = await store.markOrderPaid((await store.createOrder(session.id)).id);
        await store.updateOrderStatus(order.id, "Cancelled");
        const after = (await store.getInsights({ preset: "today" })).kpis;
        expect(after.orders).toBe(before.orders);
        expect(after.salesSen).toBe(before.salesSen);
      });

      it("insights match the domain over listOrders", async () => {
        const store = await make();
        const orders = await store.listOrders();
        const items = await store.listItems();
        const from = fixtures.now().getTime();
        const got = await store.getInsights({ preset: "7d" });
        const to = fixtures.now().getTime();
        // A 7-day window ends at the instant the store read its clock.
        const now = Date.parse(got.current.until);
        expect(now).toBeGreaterThanOrEqual(from);
        expect(now).toBeLessThanOrEqual(to);
        expect(got).toEqual(computeInsights(orders, items, { preset: "7d" }, new Date(now)));
        expect(got.kpis.orders).toBeGreaterThan(0);
      });

      it("pairings are menu-level only", async () => {
        const store = await make();
        const pairs = await store.getPairings();
        expect(pairs.length).toBeGreaterThan(0);
        const listed = new Set((await store.listItems()).filter((i) => !i.archived).map((i) => i.id));
        for (const p of pairs) {
          expect(Object.keys(p).sort()).toEqual(["confidence", "itemId", "withItemId"]);
          expect(listed.has(p.itemId)).toBe(true);
          expect(listed.has(p.withItemId)).toBe(true);
        }
      });

      it("kitchen stats count today's ready orders", async () => {
        const store = await make();
        const before = await store.getKitchenStats();
        const { session } = await sessionWithCart(store);
        const order = await store.markOrderPaid((await store.createOrder(session.id)).id);
        await store.updateOrderStatus(order.id, "Cooking");
        await store.updateOrderStatus(order.id, "Ready");
        const after = await store.getKitchenStats();
        expect(after.readyToday).toBe(before.readyToday + 1);
        expect(after.avgPrepSecToday).not.toBeNull();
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
