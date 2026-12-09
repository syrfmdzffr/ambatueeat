import { describe, expect, it } from "vitest";
import { formatMytDate, mytRange, mytYmd, mytYmdStart } from "./myt";

describe("Malaysia dates", () => {
  it("mytYmd names the Malaysia day", () => {
    expect(mytYmd(Date.parse("2026-12-08T16:00:00Z"))).toBe("2026-12-09");
    expect(mytYmd(Date.parse("2026-12-08T15:59:59Z"))).toBe("2026-12-08");
  });

  it("mytYmdStart is Malaysia midnight, null for bad dates", () => {
    expect(mytYmdStart("2026-12-09")).toBe(Date.parse("2026-12-08T16:00:00Z"));
    expect(mytYmdStart("2026-02-30")).toBeNull();
    expect(mytYmdStart("9 Dec")).toBeNull();
  });

  it("mytRange uses Malaysia days, until exclusive", () => {
    expect(mytRange("2026-12-01", "2026-12-09")).toEqual({
      since: "2026-11-30T16:00:00.000Z",
      until: "2026-12-09T16:00:00.000Z",
    });
    expect(mytRange("2026-12-09", "2026-12-09")).toEqual({
      since: "2026-12-08T16:00:00.000Z",
      until: "2026-12-09T16:00:00.000Z",
    });
    expect(mytRange("2026-12-09", "2026-12-01")).toBeNull();
    expect(mytRange("2025-01-01", "2026-01-02")).toBeNull(); // 367 days
    expect(mytRange("2025-01-01", "2026-01-01")).not.toBeNull(); // 366 days
    expect(mytRange("bad", "2026-12-01")).toBeNull();
  });
});

describe("formatMytDate", () => {
  it("shows the Malaysia day, not the device's", () => {
    // 16:30 UTC on 8 Dec is 00:30 on 9 Dec in Kuala Lumpur.
    expect(formatMytDate("2026-12-08T16:30:00.000Z", "en")).toBe("9 Dec 2026");
    expect(formatMytDate("2026-12-08T15:30:00.000Z", "en")).toBe("8 Dec 2026");
    expect(formatMytDate("2026-12-08T16:30:00.000Z", "bm")).toMatch(/^9 Dis 2026$/);
  });
});
