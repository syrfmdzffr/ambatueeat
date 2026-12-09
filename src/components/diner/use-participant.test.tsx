import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { BrowserStore } from "@/data/browser-store";
import type { SessionView } from "@/data/store";
import { StoreContextProvider } from "@/data/store-provider";
import { createBrowserBus } from "@/realtime/browser-bus";
import { DINER_NAME_KEY, PARTICIPANT_KEY, useParticipant } from "./use-participant";

const buses: { close(): void }[] = [];

afterEach(() => {
  localStorage.clear();
  for (const b of buses.splice(0)) b.close();
});

async function setup() {
  const store = new BrowserStore({ storage: null });
  const bus = createBrowserBus(`test-${crypto.randomUUID()}`);
  buses.push(bus);
  const table = (await store.listTables()).find((t) => t.status === "Available")!;
  const session = await store.openSession(table.id);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StoreContextProvider store={store} bus={bus}>
      {children}
    </StoreContextProvider>
  );
  return { store, bus, session, wrapper };
}

describe("useParticipant", () => {
  it("is null until the view for the session is loaded", async () => {
    const { session, wrapper } = await setup();
    const { result } = renderHook(() => useParticipant(session.id, null), { wrapper });
    expect(result.current.me).toBeNull();
  });

  it("join() creates the participant and remembers its id and name", async () => {
    const { store, session, wrapper } = await setup();
    let view: SessionView = await store.getSession(session.id);
    const { result, rerender } = renderHook(() => useParticipant(session.id, view), { wrapper });
    await act(async () => {
      await result.current.join("  Aina ");
    });
    expect(localStorage.getItem(DINER_NAME_KEY)).toBe("Aina");
    const id = localStorage.getItem(PARTICIPANT_KEY(session.id));
    // Before the view catches up, the joined participant is already "me".
    expect(result.current.me).toMatchObject({ id, displayName: "Aina" });
    view = await store.getSession(session.id);
    rerender();
    expect(result.current.me?.id).toBe(id);
  });

  it("recognises a remembered participant of the session", async () => {
    const { store, session, wrapper } = await setup();
    const p = await store.joinSession(session.id, "Zahid");
    localStorage.setItem(PARTICIPANT_KEY(session.id), p.id);
    const view = await store.getSession(session.id);
    const { result } = renderHook(() => useParticipant(session.id, view), { wrapper });
    expect(result.current.me).toEqual(p);
  });

  it("forgets a remembered id the session does not contain", async () => {
    const { store, session, wrapper } = await setup();
    localStorage.setItem(PARTICIPANT_KEY(session.id), "part-from-elsewhere");
    const view = await store.getSession(session.id);
    const { result } = renderHook(() => useParticipant(session.id, view), { wrapper });
    expect(result.current.me).toBeNull();
    await waitFor(() => expect(localStorage.getItem(PARTICIPANT_KEY(session.id))).toBeNull());
  });

  it("ignores a view that belongs to another session", async () => {
    const { store, session, wrapper } = await setup();
    const p = await store.joinSession(session.id, "Nabil");
    localStorage.setItem(PARTICIPANT_KEY(session.id), p.id);
    const view = await store.getSession(session.id);
    const { result } = renderHook(() => useParticipant("sess-other", view), { wrapper });
    expect(result.current.me).toBeNull();
    expect(localStorage.getItem(PARTICIPANT_KEY(session.id))).toBe(p.id);
  });
});
