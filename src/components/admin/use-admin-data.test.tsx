import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StoreError, type DataStore } from "@/data/store";
import { renderAdmin } from "@/test/render-admin";
import { adminErrorText, useAdminAction, useAdminData, type AdminDataOptions } from "./use-admin-data";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

function Probe({ load, refreshOn }: { load: (s: DataStore) => Promise<string>; refreshOn?: AdminDataOptions["refreshOn"] }) {
  const { data, error } = useAdminData(load, { refreshOn });
  return (
    <p data-testid="probe">
      {data ?? "none"}|{error ?? "ok"}
    </p>
  );
}

const probe = () => screen.getByTestId("probe");

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe("useAdminData", () => {
  it("reloads on matching events and demo.reset", async () => {
    let n = 0;
    const load = vi.fn(async () => `load ${++n}`);
    const { bus } = renderAdmin(
      <Probe load={load} refreshOn={(e) => e.type === "catalog.changed" && e.kind === "menu"} />,
    );
    await waitFor(() => expect(probe()).toHaveTextContent("load 1|ok"));

    act(() => bus.publish({ type: "catalog.changed", kind: "tables" }));
    act(() => bus.publish({ type: "cart.changed", sessionId: "x" }));
    await act(async () => {});
    expect(load).toHaveBeenCalledTimes(1);

    act(() => bus.publish({ type: "catalog.changed", kind: "menu" }));
    await waitFor(() => expect(probe()).toHaveTextContent("load 2|ok"));
    act(() => bus.publish({ type: "demo.reset" }));
    await waitFor(() => expect(probe()).toHaveTextContent("load 3|ok"));
  });

  it("FORBIDDEN gives denied; other failures give failed", async () => {
    renderAdmin(<Probe load={async () => Promise.reject(new StoreError("FORBIDDEN"))} />);
    await waitFor(() => expect(probe()).toHaveTextContent("none|denied"));
  });

  it("other failures give failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderAdmin(<Probe load={async () => Promise.reject(new Error("boom"))} />);
    await waitFor(() => expect(probe()).toHaveTextContent("none|failed"));
    vi.restoreAllMocks();
  });

  it("UNAUTHENTICATED asks the staff provider to refresh", async () => {
    const { staffRefresh } = renderAdmin(<Probe load={async () => Promise.reject(new StoreError("UNAUTHENTICATED"))} />);
    await waitFor(() => expect(staffRefresh).toHaveBeenCalledTimes(1));
  });

  it("a stale response is dropped", async () => {
    const answers = [deferred<string>(), deferred<string>()];
    let call = 0;
    const load = vi.fn(() => answers[call++].promise);
    const { bus } = renderAdmin(<Probe load={load} refreshOn={() => true} />);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    act(() => bus.publish({ type: "catalog.changed", kind: "menu" }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));

    await act(async () => answers[1].resolve("new"));
    expect(probe()).toHaveTextContent("new|ok");
    await act(async () => answers[0].resolve("old"));
    expect(probe()).toHaveTextContent("new|ok");
  });
});

function ActionProbe({ fn }: { fn: (s: DataStore) => Promise<unknown> }) {
  const action = useAdminAction();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          void action.run(fn);
          void action.run(fn);
        }}
      >
        Go
      </button>
      <p data-testid="action">
        {action.busy ? "busy" : "idle"}|{action.error ?? "ok"}
      </p>
    </>
  );
}

describe("useAdminAction", () => {
  it("useAdminAction ignores a double submit", async () => {
    const gate = deferred<void>();
    const fn = vi.fn(async () => gate.promise);
    renderAdmin(<ActionProbe fn={fn} />);
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("action")).toHaveTextContent("busy|ok");
    await act(async () => gate.resolve());
    expect(screen.getByTestId("action")).toHaveTextContent("idle|ok");
  });

  it("keeps the store error code", async () => {
    renderAdmin(<ActionProbe fn={async () => Promise.reject(new StoreError("IN_USE"))} />);
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    await waitFor(() => expect(screen.getByTestId("action")).toHaveTextContent("idle|IN_USE"));
  });

  it("adminErrorText maps codes to copy", () => {
    expect(adminErrorText("IN_USE", "en", { IN_USE: "errInUseCategory" })).toBe(
      "Move or delete this category's dishes first.",
    );
    expect(adminErrorText("DUPLICATE", "en")).toBe("That name or code is already taken.");
    expect(adminErrorText("LAST_OWNER", "bm")).toBe("Kekalkan sekurang-kurangnya seorang Pemilik.");
    expect(adminErrorText("FORBIDDEN", "en")).toBe("Your role can't do that.");
    expect(adminErrorText("failed", "en")).toBe("Something went wrong. Please try again.");
  });
});
