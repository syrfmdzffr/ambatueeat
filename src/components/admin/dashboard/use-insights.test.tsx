import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserStore } from "@/data/browser-store";
import type { InsightsRange } from "@/domain/insights";
import type { Order } from "@/domain/types";
import { renderAdmin } from "@/test/render-admin";
import { useInsights } from "./use-insights";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const TODAY: InsightsRange = { preset: "today" };

function Probe() {
  const { data, error } = useInsights(TODAY);
  return (
    <p data-testid="probe">
      {data ? data.kpis.orders : "none"}|{error ?? "ok"}
    </p>
  );
}

/** Lets the store's promises settle (timers are fake; promises are not). */
const flush = () => act(async () => {});
const changed = { type: "order.changed", order: {} as Order } as const;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useInsights", () => {
  it("reloads on order.changed at most once per 5 seconds", async () => {
    const spy = vi.spyOn(BrowserStore.prototype, "getInsights");
    const { bus } = renderAdmin(<Probe />);
    await flush();
    expect(screen.getByTestId("probe")).toHaveTextContent(/^\d+\|ok$/);
    expect(spy).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 5; i++) {
      act(() => bus.publish(changed));
      await act(async () => vi.advanceTimersByTime(200));
    }
    expect(spy).toHaveBeenCalledTimes(2);
    await act(async () => vi.advanceTimersByTime(5000));
    await flush();
    expect(spy).toHaveBeenCalledTimes(3);
    await act(async () => vi.advanceTimersByTime(20_000));
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("demo.reset reloads", async () => {
    const spy = vi.spyOn(BrowserStore.prototype, "getInsights");
    const { bus } = renderAdmin(<Probe />);
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);
    act(() => bus.publish({ type: "demo.reset" }));
    await flush();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("does nothing for a null range", async () => {
    const spy = vi.spyOn(BrowserStore.prototype, "getInsights");
    function NullProbe() {
      const { data } = useInsights(null);
      return <p data-testid="probe">{data ? "data" : "none"}</p>;
    }
    renderAdmin(<NullProbe />);
    await flush();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByTestId("probe")).toHaveTextContent("none");
  });
});
