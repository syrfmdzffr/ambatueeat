import { render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserStore } from "./browser-store";
import { HttpStore } from "./http-store";
import { createBrowserBus } from "@/realtime/browser-bus";
import { StoreContextProvider, StoreProvider, useBus, useStore } from "./store-provider";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  close() {}
}

afterEach(() => {
  FakeEventSource.instances = [];
  vi.unstubAllGlobals();
  localStorage.clear();
});

function Probe({ onReady }: { onReady: (v: { store: unknown; bus: ReturnType<typeof useBus> }) => void }) {
  const store = useStore();
  const bus = useBus();
  onReady({ store, bus });
  return <p>{store instanceof HttpStore ? "http" : store instanceof BrowserStore ? "browser" : "?"}</p>;
}

describe("StoreProvider", () => {
  it("uses BrowserStore with a working browser bus in demo mode", async () => {
    let got: { store: unknown; bus: ReturnType<typeof useBus> } | null = null;
    render(
      <StrictMode>
        <StoreProvider demo>
          <Probe onReady={(v) => (got = v)} />
        </StoreProvider>
      </StrictMode>,
    );
    expect(screen.getByText("browser")).toBeInTheDocument();
    const { store, bus } = got!;
    expect(store).toBeInstanceOf(BrowserStore);
    // StrictMode's mount/unmount/mount must not leave the bus closed.
    await new Promise((r) => setTimeout(r, 10));
    const fn = vi.fn();
    bus.subscribe(fn);
    (store as BrowserStore).reset();
    expect(fn).toHaveBeenCalledWith({ type: "demo.reset" });
  });

  it("does not build the demo store (seed, clock, localStorage) until a method is called", async () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    let store: unknown = null;
    render(
      <StoreProvider demo>
        <Probe onReady={(v) => (store = v.store)} />
      </StoreProvider>,
    );
    expect(getItem).not.toHaveBeenCalled();
    expect(await (store as BrowserStore).listTables()).toHaveLength(12);
    expect(getItem).toHaveBeenCalled();
    getItem.mockRestore();
  });

  it("uses HttpStore with the SSE bus in real mode", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    let got: { store: unknown; bus: ReturnType<typeof useBus> } | null = null;
    render(
      <StoreProvider demo={false}>
        <Probe onReady={(v) => (got = v)} />
      </StoreProvider>,
    );
    expect(screen.getByText("http")).toBeInTheDocument();
    expect(got!.store).toBeInstanceOf(HttpStore);
    got!.bus.subscribe(() => {});
    expect(FakeEventSource.instances.map((e) => e.url)).toEqual(["/api/events"]);
  });

  it("keeps the same store across re-renders and closes the demo bus on unmount", async () => {
    const stores = new Set<unknown>();
    const buses = new Set<ReturnType<typeof useBus>>();
    const tree = (n: number) => (
      <StoreProvider demo>
        <Probe
          onReady={(v) => {
            stores.add(v.store);
            buses.add(v.bus);
          }}
        />
        <span>{n}</span>
      </StoreProvider>
    );
    const { rerender, unmount } = render(tree(1));
    rerender(tree(2));
    expect(stores.size).toBe(1);
    const [bus] = buses;
    unmount();
    await new Promise((r) => setTimeout(r, 10));
    const fn = vi.fn();
    bus.subscribe(fn);
    bus.publish({ type: "demo.reset" });
    expect(fn).not.toHaveBeenCalled();
  });

  it("useStore outside the provider throws a clear error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Probe onReady={() => {}} />)).toThrow(/StoreProvider/);
    spy.mockRestore();
  });
});

describe("StoreContextProvider", () => {
  it("hands its own store and bus to useStore and useBus", () => {
    const store = new BrowserStore({ storage: null });
    const bus = createBrowserBus();
    let got: { store: unknown; bus: ReturnType<typeof useBus> } | null = null;
    render(
      <StoreContextProvider store={store} bus={bus}>
        <Probe onReady={(v) => (got = v)} />
      </StoreContextProvider>,
    );
    expect(got!.store).toBe(store);
    expect(got!.bus).toBe(bus);
    bus.close();
  });
});
