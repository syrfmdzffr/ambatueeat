import { describe, expect, it } from "vitest";
import { canTransition, formatOrderId, nextKitchenStatus } from "./order-status";
import type { OrderStatus } from "./types";

describe("canTransition", () => {
  const allowed: [OrderStatus, OrderStatus][] = [
    ["PendingPayment", "New"],
    ["PendingPayment", "Cancelled"],
    ["New", "Cooking"],
    ["New", "Cancelled"],
    ["Cooking", "Ready"],
    ["Ready", "Served"],
  ];

  it.each(allowed)("allows %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  const rejected: [OrderStatus, OrderStatus][] = [
    ["Served", "Cooking"],
    ["New", "Ready"],
    ["Cooking", "Cooking"],
    ["Cancelled", "New"],
  ];

  it.each(rejected)("rejects %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });
});

describe("nextKitchenStatus", () => {
  it("advances New -> Cooking -> Ready -> Served", () => {
    expect(nextKitchenStatus("New")).toBe("Cooking");
    expect(nextKitchenStatus("Cooking")).toBe("Ready");
    expect(nextKitchenStatus("Ready")).toBe("Served");
  });

  it("returns null otherwise", () => {
    expect(nextKitchenStatus("Served")).toBeNull();
    expect(nextKitchenStatus("PendingPayment")).toBeNull();
    expect(nextKitchenStatus("Cancelled")).toBeNull();
  });
});

describe("formatOrderId", () => {
  it("zero-pads to at least 3 digits", () => {
    expect(formatOrderId(7)).toBe("A-007");
    expect(formatOrderId(41)).toBe("A-041");
    expect(formatOrderId(1203)).toBe("A-1203");
  });
});
