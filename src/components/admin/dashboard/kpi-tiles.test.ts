import { describe, expect, it } from "vitest";
import { computeInsights, type Insights, type KpiSet } from "@/domain/insights";
import { kpiTiles } from "./kpi-tiles";

const NOW = new Date("2026-12-09T11:00:00.000Z");

function withKpis(cur: Partial<KpiSet>, prev: Partial<KpiSet>): Insights {
  const base = computeInsights([], [], { preset: "today" }, NOW)!;
  return { ...base, kpis: { ...base.kpis, ...cur }, previousKpis: { ...base.previousKpis, ...prev } };
}

describe("kpiTiles", () => {
  it("writes the prep change with its direction in words only", () => {
    const slower = kpiTiles(withKpis({ avgPrepSec: 700 }, { avgPrepSec: 637 }), "en", "vs last Wed")[2];
    expect(slower.change).toMatchObject({ text: "1m 3s slower vs last Wed", trend: "bad" });
    const faster = kpiTiles(withKpis({ avgPrepSec: 600 }, { avgPrepSec: 660 }), "en", "vs last Wed")[2];
    expect(faster.change).toMatchObject({ text: "1m 0s faster vs last Wed", trend: "good" });
  });
});
