import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { BrowserStore } from "@/data/browser-store";
import { tableLabel } from "@/i18n/dict";
import { placePaidOrder, renderKitchen } from "@/test/render-kitchen";
import { SOUND_KEY, type Chime } from "./sound";

type FakeChime = { play: Mock<Chime["play"]>; prime: Mock<Chime["prime"]> };
let chime: FakeChime;

beforeEach(() => {
  localStorage.clear();
  chime = { play: vi.fn<Chime["play"]>(async () => {}), prime: vi.fn<Chime["prime"]>() };
});
afterEach(() => {
  vi.restoreAllMocks();
});

const region = (name: string) => screen.getByRole("region", { name });
const settle = () => new Promise((r) => setTimeout(r, 20));

async function tableNameOf(store: BrowserStore, tableId: string) {
  return tableLabel((await store.listTables()).find((t) => t.id === tableId)!, "en");
}

describe("kitchen sound and announcements", () => {
  it("no chime on first load", async () => {
    await renderKitchen({ chime });
    await settle();
    expect(chime.play).not.toHaveBeenCalled();
  });

  it("chimes once and announces when a paid order arrives", async () => {
    const { store } = await renderKitchen({ chime });
    const order = await placePaidOrder(store);
    const name = await tableNameOf(store, order.tableId);
    await waitFor(() => expect(chime.play).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status")).toHaveTextContent(`New order ${order.id} for ${name}`);
    expect(within(region("New")).getByRole("article", { name })).toBeInTheDocument();
    await settle();
    expect(chime.play).toHaveBeenCalledTimes(1);
  });

  it("two orders in one refresh chime once and are both announced", async () => {
    const { store, bus } = await renderKitchen({ chime });
    const publish = vi.spyOn(bus, "publish").mockImplementation(() => {});
    const a = await placePaidOrder(store);
    const b = await placePaidOrder(store);
    publish.mockRestore();
    bus.publish({ type: "order.changed", order: b });
    await waitFor(() => expect(chime.play).toHaveBeenCalledTimes(1));
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(a.id);
    expect(status).toHaveTextContent(b.id);
    await settle();
    expect(chime.play).toHaveBeenCalledTimes(1);
  });

  it("no chime when an order moves or after demo reset", async () => {
    const { store } = await renderKitchen({ chime });
    fireEvent.click(within(region("New")).getByRole("button", { name: "Start cooking" }));
    await waitFor(() => expect(within(region("Cooking")).getAllByRole("article")).toHaveLength(2));
    store.reset();
    await waitFor(() => expect(within(region("New")).getAllByRole("article")).toHaveLength(1));
    await settle();
    expect(chime.play).not.toHaveBeenCalled();
  });

  it("sound off: no chime, choice persisted", async () => {
    const { store } = await renderKitchen({ chime });
    fireEvent.click(screen.getByRole("button", { name: "Sound on" }));
    const button = screen.getByRole("button", { name: "Sound off" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(localStorage.getItem(SOUND_KEY)).toBe("off");
    const order = await placePaidOrder(store);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(order.id));
    await settle();
    expect(chime.play).not.toHaveBeenCalled();
  });

  it("blocked autoplay shows the enable hint and a tap re-enables sound", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      chime.play.mockImplementation(() => Promise.reject(new DOMException("blocked", "NotAllowedError")));
      const { store } = await renderKitchen({ chime });
      await placePaidOrder(store);
      const hint = await screen.findByRole("button", { name: "Tap to turn on sound" });
      await settle();
      expect(unhandled).not.toHaveBeenCalled();

      fireEvent.click(hint);
      expect(chime.prime).toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Sound on" })).toBeInTheDocument();

      chime.play.mockImplementation(async () => {});
      await placePaidOrder(store);
      await waitFor(() => expect(chime.play).toHaveBeenCalledTimes(2));
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("first tap anywhere primes the audio", async () => {
    await renderKitchen({ chime });
    fireEvent.pointerDown(document.body);
    expect(chime.prime).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document.body);
    fireEvent.keyDown(document.body, { key: "a" });
    expect(chime.prime).toHaveBeenCalledTimes(1);
  });
});
