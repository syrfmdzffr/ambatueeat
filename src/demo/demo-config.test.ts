import { describe, expect, it } from "vitest";
import { BrowserStore } from "@/data/browser-store";
import { buildSeed } from "@/data/seed";
import type { DataStore } from "@/data/store";
import type { AppEvent } from "@/realtime/events";
import { DEMO_TABLE_ID } from "./co-diners";
import { DEMO_PANES, DEMO_TABLE_TOKEN, resetDemo } from "./demo-config";

describe("demo-config", () => {
  it("the demo token is table-4's seeded token on any day", () => {
    for (const now of [new Date("2026-12-09T04:00:00Z"), new Date("2027-06-30T15:30:00Z")]) {
      expect(buildSeed(now).tables.find((t) => t.id === DEMO_TABLE_ID)!.qrToken).toBe(DEMO_TABLE_TOKEN);
    }
  });

  it("panes run the diner, kitchen and dashboard in order", () => {
    expect(DEMO_PANES.map((p) => [p.step, p.src])).toEqual([
      [1, "/t/f5s4kqbbuv"],
      [2, "/kitchen"],
      [3, "/admin"],
    ]);
  });

  it("resetDemo resets a BrowserStore only", async () => {
    const events: AppEvent[] = [];
    const store = new BrowserStore({ storage: null, bus: { publish: (e) => void events.push(e), subscribe: () => () => {} } });
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    const me = await store.joinSession(session.id, "Aina");
    const [item] = await store.listItems();
    await store.setCartLine(session.id, me.id, item.id, 1);
    const order = await store.createOrder(session.id);
    events.length = 0;

    expect(resetDemo(store)).toBe(true);
    expect(await store.getOrder(order.id)).toBeNull();
    expect(events).toEqual([{ type: "demo.reset" }]);

    expect(resetDemo({} as DataStore)).toBe(false);
  });
});
