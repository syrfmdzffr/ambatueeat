import { describe, expect, it } from "vitest";
import { mulberry32, randInt } from "@/data/rng";
import { calcTotals } from "./pricing";
import { SplitError, splitBill } from "./split";
import type { OrderItem, Participant, SplitMethod } from "./types";

const person = (id: string): Participant => ({ id, sessionId: "s-1", displayName: id });
const line = (participantId: string | null, unitPriceSen: number, qty = 1): OrderItem => ({
  itemId: `i-${unitPriceSen}`,
  participantId,
  qty,
  unitPriceSen,
  remarks: "",
});
const amounts = (shares: { amountSen: number }[]) => shares.map((s) => s.amountSen);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

const you = person("p-you");
const zahid = person("p-zahid");
const nabil = person("p-nabil");
const table = [you, zahid, nabil];

describe("splitBill", () => {
  it("equal splits RM 48.62 three ways", () => {
    const shares = splitBill({ items: [], totalSen: 4862 }, "equal", table);
    expect(shares).toEqual([
      { participantId: "p-you", amountSen: 1621 },
      { participantId: "p-zahid", amountSen: 1621 },
      { participantId: "p-nabil", amountSen: 1620 },
    ]);
  });

  it("byItem matches the mockup", () => {
    const items = [
      line("p-you", 1350),
      line("p-you", 350),
      line("p-zahid", 1290),
      line("p-zahid", 350),
      line("p-nabil", 1290),
    ];
    const shares = splitBill({ items, totalSen: 4862 }, "byItem", table);
    expect(shares.map((s) => s.participantId)).toEqual(["p-you", "p-zahid", "p-nabil"]);
    expect(amounts(shares)).toEqual([1785, 1722, 1355]);
  });

  it("byItem skips a participant with no items", () => {
    const items = [line("p-you", 1350, 2), line("p-nabil", 1290)];
    const shares = splitBill({ items, totalSen: 4252 }, "byItem", table);
    expect(shares.map((s) => s.participantId)).toEqual(["p-you", "p-nabil"]);
    expect(sum(amounts(shares))).toBe(4252);
  });

  it("byItem spreads unassigned items evenly", () => {
    const shares = splitBill({ items: [line(null, 1291)], totalSen: 1356 }, "byItem", [
      you,
      zahid,
    ]);
    expect(shares).toHaveLength(2);
    expect(Math.abs(shares[0].amountSen - shares[1].amountSen)).toBeLessThanOrEqual(1);
    expect(sum(amounts(shares))).toBe(1356);
  });

  it("onePays gives the payer the whole total", () => {
    const order = { items: [line("p-you", 1290)], totalSen: 1355 };
    expect(splitBill(order, "onePays", table, "p-zahid")).toEqual([
      { participantId: "p-zahid", amountSen: 1355 },
    ]);
    expect(() => splitBill(order, "onePays", table, "p-stranger")).toThrow(SplitError);
    expect(() => splitBill(order, "onePays", table)).toThrow(SplitError);
  });

  it("no participants throws SplitError", () => {
    const order = { items: [line(null, 1290)], totalSen: 1355 };
    for (const method of ["byItem", "equal", "onePays"] as const) {
      expect(() => splitBill(order, method, [], "p-you")).toThrow(SplitError);
    }
  });

  it("shares sum exactly to totalSen", () => {
    const rng = mulberry32(7);
    for (let n = 0; n < 300; n++) {
      const people = Array.from({ length: randInt(rng, 1, 6) }, (_, i) => person(`p-${i}`));
      const items = Array.from({ length: randInt(rng, 1, 8) }, () => {
        const who = randInt(rng, -1, people.length - 1);
        return line(who < 0 ? null : people[who].id, randInt(rng, 100, 5000), randInt(rng, 1, 5));
      });
      const promo = rng() < 0.5 ? 0 : randInt(rng, 10, 20);
      const { totalSen } = calcTotals(items, promo);
      const payerId = people[randInt(rng, 0, people.length - 1)].id;
      for (const method of ["byItem", "equal", "onePays"] as SplitMethod[]) {
        const shares = splitBill({ items, totalSen }, method, people, payerId);
        expect(sum(amounts(shares))).toBe(totalSen);
        for (const s of shares) {
          expect(Number.isInteger(s.amountSen)).toBe(true);
          expect(s.amountSen).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it("totalSen 0 gives zero shares that still sum to 0", () => {
    const order = { items: [line("p-you", 1290), line("p-zahid", 350)], totalSen: 0 };
    for (const method of ["byItem", "equal", "onePays"] as SplitMethod[]) {
      const shares = splitBill(order, method, table, "p-you");
      expect(shares.length).toBeGreaterThan(0);
      expect(amounts(shares).every((a) => a === 0)).toBe(true);
      expect(sum(amounts(shares))).toBe(0);
    }
  });
});
