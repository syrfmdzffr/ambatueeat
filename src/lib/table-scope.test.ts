import { describe, expect, it } from "vitest";
import { eventsUrl, tableTokenFromPath } from "./table-scope";

describe("table-scope", () => {
  it("table token and events URL from the page path", () => {
    expect(tableTokenFromPath("/t/f5s4kqbbuv")).toBe("f5s4kqbbuv");
    expect(tableTokenFromPath("/t/f5s4kqbbuv/bill")).toBe("f5s4kqbbuv");
    expect(tableTokenFromPath("/t/a%20b/cart")).toBe("a b");
    expect(tableTokenFromPath("/kitchen")).toBeNull();
    expect(tableTokenFromPath("/t/")).toBeNull();
    expect(tableTokenFromPath(undefined)).toBeNull();
    expect(tableTokenFromPath(null)).toBeNull();
    expect(eventsUrl(null)).toBe("/api/events");
    expect(eventsUrl("a b")).toBe("/api/events?table=a+b");
  });
});
