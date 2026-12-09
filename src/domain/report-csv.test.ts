import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import { computeInsights, type Insights } from "./insights";
import { csvCell, dailyCsv, dishesCsv, reportFileName, toCsv } from "./report-csv";

const INSIGHTS_NOW = new Date("2026-12-09T11:00:00.000Z");
const BOM = "﻿";

function twoDays(): Insights {
  const base = computeInsights([], [], { from: "2026-12-08", to: "2026-12-09" }, INSIGHTS_NOW)!;
  return {
    ...base,
    daily: [
      { ymd: "2026-12-08", orders: 2, salesSen: 3000, avgBillSen: 1500 },
      { ymd: "2026-12-09", orders: 0, salesSen: 0, avgBillSen: null },
    ],
  };
}

describe("report CSV", () => {
  it("cells that start a formula are prefixed and quoted", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+1")).toBe(`"'+1"`);
    expect(csvCell("-1")).toBe(`"'-1"`);
    expect(csvCell("@a")).toBe(`"'@a"`);
    expect(csvCell("\tx")).toBe(`"'\tx"`);
    expect(csvCell("\rx")).toBe(`"'\rx"`);
    expect(csvCell("\n=1+1")).toBe(`"'\n=1+1"`);
    expect(csvCell("  =1+1")).toBe(`"'  =1+1"`);
    expect(csvCell("\uFF1DSUM(A1)")).toBe(`"'\uFF1DSUM(A1)"`);
    expect(csvCell("Teh - kurang manis")).toBe("Teh - kurang manis");
    expect(csvCell("Nasi, Lemak")).toBe('"Nasi, Lemak"');
    expect(csvCell('Say "hi"')).toBe('"Say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell("Teh Tarik")).toBe("Teh Tarik");
    expect(csvCell(1290)).toBe("1290");
    expect(csvCell(-5)).toBe("-5");
  });

  it("toCsv starts with a BOM and joins rows with CRLF", () => {
    expect(toCsv([["a", 1], ["b,c", 2]])).toBe(`${BOM}a,1\r\n"b,c",2`);
  });

  it("dailyCsv writes one row per day with money in ringgit", () => {
    const csv = dailyCsv(twoDays(), "en");
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(3);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(lines[0]).toBe(`${BOM}Date,Orders,Sales (RM),Average bill (RM)`);
    expect(lines[1]).toBe("2026-12-08,2,30.00,15.00");
    expect(lines[2]).toBe("2026-12-09,0,0.00,");
  });

  it("dishesCsv uses the language's names", () => {
    const seed = buildSeed(INSIGHTS_NOW);
    const insights = computeInsights(seed.orders, seed.items, { preset: "7d" }, INSIGHTS_NOW)!;
    const en = dishesCsv(insights, seed.items, "en");
    expect(en.startsWith(`${BOM}Dish,Category id,Quantity,Sales (RM),Median prep (min),Prep target (min)`)).toBe(true);
    expect(en).toContain("Beef Tom Yum,cat-thai,");
    const bm = dishesCsv(insights, seed.items, "bm");
    expect(bm).toContain("Tom Yum Daging,cat-thai,");
    expect(bm.split("\r\n")).toHaveLength(insights.sellers.byItem.length + 1);

    const siakap = insights.prep.find((r) => r.itemId === "item-siakap-tiga-rasa")!;
    const row = en.split("\r\n").find((l) => l.startsWith("Three-Flavour Sea Bass,"))!;
    expect(row.split(",").slice(-2)).toEqual([(siakap.medianSec / 60).toFixed(1), "18"]);
  });

  it("a staff-typed formula in a dish name is defused", () => {
    const seed = buildSeed(INSIGHTS_NOW);
    const items = seed.items.map((i) => (i.id === "item-teh-tarik" ? { ...i, nameEn: '=HYPERLINK("http://x")' } : i));
    const insights = computeInsights(seed.orders, items, { preset: "today" }, INSIGHTS_NOW)!;
    expect(dishesCsv(insights, items, "en")).toContain(`"'=HYPERLINK(""http://x"")",cat-minuman,`);
  });

  it("reportFileName", () => {
    expect(reportFileName("daily", { from: "2026-12-01", to: "2026-12-07" })).toBe(
      "ambatueeat-daily-2026-12-01_2026-12-07.csv",
    );
    expect(reportFileName("dishes", { from: "2026-12-03", to: "2026-12-09" })).toBe(
      "ambatueeat-dishes-2026-12-03_2026-12-09.csv",
    );
  });
});
