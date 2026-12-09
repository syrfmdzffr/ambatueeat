import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserStore } from "@/data/browser-store";
import { createBrowserBus, type BrowserBus } from "@/realtime/browser-bus";
import {
  CO_DINERS,
  DEMO_TABLE_ID,
  ensureCoDiners,
  memoryCoDinerIds,
  rememberedCoDinerIds,
  startCoDinerAutoPay,
  type CoDinerIdStore,
  type Schedule,
} from "./co-diners";

const NASI_LEMAK = "item-nasi-lemak-ayam";
const TEH_TARIK = "item-teh-tarik";
const PAD_KRA_PAO = "item-nasi-pad-kra-pao";

const buses: BrowserBus[] = [];
afterEach(() => {
  for (const b of buses.splice(0)) b.close();
});

function setup() {
  const bus = createBrowserBus(`co-diners-${crypto.randomUUID()}`);
  buses.push(bus);
  const store = new BrowserStore({ storage: null, bus });
  return { store, bus };
}

/** A fake scheduler: collects [fn, ms, cancel] and runs nothing by itself. */
function fakeSchedule() {
  const calls: { fn: () => void; ms: number; cancel: ReturnType<typeof vi.fn> }[] = [];
  const schedule: Schedule = (fn, ms) => {
    const cancel = vi.fn();
    calls.push({ fn, ms, cancel });
    return cancel;
  };
  return { calls, schedule };
}

/** Lets pending store calls and event handlers finish. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};

/** The demo table's session with the co-diners and You (Aina, with one Pad Kra Pao), ordered. */
async function demoOrder(name = "Aina") {
  const { store, bus } = setup();
  const session = await store.openSession(DEMO_TABLE_ID);
  const coDiners = await ensureCoDiners(store, session.id);
  const me = await store.joinSession(session.id, name);
  await store.setCartLine(session.id, me.id, PAD_KRA_PAO, 1);
  const order = await store.createOrder(session.id);
  const coDinerIds = coDiners.map((p) => p.id);
  return { store, bus, session, me, coDiners, coDinerIds, order };
}

describe("ensureCoDiners", () => {
  it("ensureCoDiners twice joins each once and adds their lines once", async () => {
    const { store } = setup();
    const session = await store.openSession(DEMO_TABLE_ID);
    const first = await ensureCoDiners(store, session.id);
    const second = await ensureCoDiners(store, session.id);
    expect(first.map((p) => p.displayName)).toEqual([...CO_DINERS]);
    expect(second).toEqual(first);

    const view = await store.getSession(session.id);
    expect(view.participants.map((p) => p.displayName)).toEqual(["Zahid", "Nabil"]);
    const [zahid, nabil] = first;
    const lines = view.lines.map((l) => [l.participantId, l.itemId, l.qty]);
    expect(lines).toHaveLength(3);
    expect(lines).toEqual(
      expect.arrayContaining([
        [zahid.id, NASI_LEMAK, 1],
        [zahid.id, TEH_TARIK, 1],
        [nabil.id, NASI_LEMAK, 1],
      ]),
    );
  });

  it("two concurrent calls (React StrictMode runs the load effect twice) join each co-diner once", async () => {
    const { store } = setup();
    const session = await store.openSession(DEMO_TABLE_ID);
    const ids = memoryCoDinerIds();
    const [a, b] = await Promise.all([ensureCoDiners(store, session.id, ids), ensureCoDiners(store, session.id, ids)]);
    expect(b).toEqual(a);
    const view = await store.getSession(session.id);
    expect(view.participants.map((p) => p.displayName)).toEqual(["Zahid", "Nabil"]);
    expect(view.lines).toHaveLength(3);
    expect(rememberedCoDinerIds(session.id, ids)).toEqual(a.map((p) => p.id));
    // Once the first seeding has settled, a later call still finds them by id.
    expect(await ensureCoDiners(store, session.id, ids)).toEqual(a);
    expect((await store.getSession(session.id)).participants).toHaveLength(2);
  });

  it("a failed seeding does not stick: the next call tries again", async () => {
    const { store } = setup();
    const session = await store.openSession(DEMO_TABLE_ID);
    const ids = memoryCoDinerIds();
    const join = vi.spyOn(store, "joinSession").mockRejectedValueOnce(new Error("boom"));
    await expect(ensureCoDiners(store, session.id, ids)).rejects.toThrow("boom");
    join.mockRestore();
    const coDiners = await ensureCoDiners(store, session.id, ids);
    expect(coDiners.map((p) => p.displayName)).toEqual(["Zahid", "Nabil"]);
  });

  it("remembers the co-diners by id, so a real diner named Zahid is not taken for one", async () => {
    const { store } = setup();
    const session = await store.openSession(DEMO_TABLE_ID);
    const ids: CoDinerIdStore = memoryCoDinerIds();
    // A real diner called Zahid is already at the table.
    const realZahid = await store.joinSession(session.id, "Zahid");
    const coDiners = await ensureCoDiners(store, session.id, ids);
    expect(coDiners.map((p) => p.displayName)).toEqual(["Zahid", "Nabil"]);
    expect(coDiners[0].id).not.toBe(realZahid.id);
    expect(rememberedCoDinerIds(session.id, ids)).toEqual(coDiners.map((p) => p.id));
    // Idempotent by id: nobody joins twice.
    expect(await ensureCoDiners(store, session.id, ids)).toEqual(coDiners);
    expect((await store.getSession(session.id)).participants).toHaveLength(3);
    expect(rememberedCoDinerIds("other-session", ids)).toEqual([]);
  });
});

describe("startCoDinerAutoPay", () => {
  it("never pays the share of a real diner named Zahid", async () => {
    const { store, bus, session, me, coDinerIds, order } = await demoOrder("Zahid");
    const { calls, schedule } = fakeSchedule();
    const stop = startCoDinerAutoPay({ store, bus, sessionId: session.id, coDinerIds, schedule });
    await store.setBillShares(order.id, "onePays", me.id);
    await settle();
    expect(calls).toHaveLength(0);

    // By item: only the simulated co-diners pay, after the real Zahid does.
    const shares = await store.setBillShares(order.id, "byItem");
    await settle();
    expect(calls).toHaveLength(0);
    await store.payBillShare(shares.find((s) => s.participantId === me.id)!.id);
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    for (const c of calls) c.fn();
    await vi.waitFor(async () => expect((await store.getOrder(order.id))!.status).toBe("New"));
    stop();
  });

  it("co-diners pay after You pays, through the injected scheduler", async () => {
    const { store, bus, session, me, order, coDinerIds } = await demoOrder();
    const { calls, schedule } = fakeSchedule();
    const stop = startCoDinerAutoPay({ store, bus, sessionId: session.id, coDinerIds, schedule });

    const shares = await store.setBillShares(order.id, "byItem");
    expect(shares).toHaveLength(3);
    await settle();
    expect(calls).toHaveLength(0);

    await store.payBillShare(shares.find((s) => s.participantId === me.id)!.id);
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    await settle();
    expect(calls).toHaveLength(2);
    expect(calls.map((c) => c.ms)).toEqual([2500, 2500]);

    for (const c of calls) c.fn();
    await vi.waitFor(async () => expect((await store.getOrder(order.id))!.status).toBe("New"));
    stop();
  });

  it("onePays by Zahid is paid after the delay with no action from You", async () => {
    const { store, bus, session, coDiners, order, coDinerIds } = await demoOrder();
    const { calls, schedule } = fakeSchedule();
    const stop = startCoDinerAutoPay({ store, bus, sessionId: session.id, coDinerIds, schedule });
    await store.setBillShares(order.id, "onePays", coDiners[0].id);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].ms).toBe(2500);
    calls[0].fn();
    await vi.waitFor(async () => expect((await store.getOrder(order.id))!.status).toBe("New"));
    stop();
  });

  it("picks up an order that was already split when it starts", async () => {
    const { store, bus, session, coDiners, order, coDinerIds } = await demoOrder();
    await store.setBillShares(order.id, "onePays", coDiners[1].id);
    const { calls, schedule } = fakeSchedule();
    const stop = startCoDinerAutoPay({ store, bus, sessionId: session.id, coDinerIds, schedule, delayMs: 100 });
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].ms).toBe(100);
    stop();
  });

  it("stop cancels pending payments", async () => {
    const { store, bus, session, me, order, coDinerIds } = await demoOrder();
    const { calls, schedule } = fakeSchedule();
    const stop = startCoDinerAutoPay({ store, bus, sessionId: session.id, coDinerIds, schedule });
    const shares = await store.setBillShares(order.id, "byItem");
    await store.payBillShare(shares.find((s) => s.participantId === me.id)!.id);
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    stop();
    for (const c of calls) expect(c.cancel).toHaveBeenCalledTimes(1);
    await settle();
    expect((await store.getOrder(order.id))!.status).toBe("PendingPayment");
    // Events after stop schedule nothing.
    await store.setBillShares(order.id, "byItem").catch(() => undefined);
    await settle();
    expect(calls).toHaveLength(2);
  });

  it("ignores other sessions' bill events", async () => {
    const { store, bus, coDiners, order, session, coDinerIds } = await demoOrder();
    const other = await store.openSession("table-5");
    const { calls, schedule } = fakeSchedule();
    const stop = startCoDinerAutoPay({ store, bus, sessionId: other.id, coDinerIds, schedule });
    await store.setBillShares(order.id, "onePays", coDiners[0].id);
    await settle();
    expect(calls).toHaveLength(0);
    expect(session.id).not.toBe(other.id);
    stop();
  });

  it("a re-split before payment does not pay stale shares", async () => {
    const { store, bus, session, coDiners, order, coDinerIds } = await demoOrder();
    const { calls, schedule } = fakeSchedule();
    const stop = startCoDinerAutoPay({ store, bus, sessionId: session.id, coDinerIds, schedule });
    await store.setBillShares(order.id, "onePays", coDiners[0].id);
    await vi.waitFor(() => expect(calls).toHaveLength(1));

    // You changes the split before Zahid's payment runs.
    const fresh = await store.setBillShares(order.id, "equal");
    await vi.waitFor(() => expect(calls[0].cancel).toHaveBeenCalled());
    await settle();
    expect(calls).toHaveLength(1); // You has not paid: nothing new is scheduled

    // Even if the stale timer fires anyway, nothing is paid and nothing throws.
    calls[0].fn();
    await settle();
    expect((await store.listBillShares(order.id)).map((s) => s.paidAt)).toEqual(fresh.map(() => null));
    expect((await store.getOrder(order.id))!.status).toBe("PendingPayment");
    stop();
  });
});
