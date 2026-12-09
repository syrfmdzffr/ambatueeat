import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserStore } from "@/data/browser-store";
import { REPO_URL } from "@/demo/demo-config";
import { setLang } from "@/i18n/use-lang";
import { renderWithStore } from "@/test/render-diner";
import { DemoStage } from "./demo-stage";

afterEach(() => {
  act(() => setLang("en"));
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("DemoStage", () => {
  it("shows three titled frames on the demo routes", () => {
    renderWithStore(<DemoStage />);
    expect(screen.getByTitle("Diner app on a phone, Table 4")).toHaveAttribute("src", "/t/f5s4kqbbuv");
    expect(screen.getByTitle("Kitchen board")).toHaveAttribute("src", "/kitchen");
    expect(screen.getByTitle("Owner dashboard")).toHaveAttribute("src", "/admin");
  });

  it("the guide is a tablist; choosing a step selects its pane", () => {
    renderWithStore(<DemoStage />);
    const list = screen.getByRole("tablist", { name: "Demo steps" });
    const tabs = within(list).getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    expect(tabs[0]).toHaveAccessibleName(expect.stringMatching(/^1 Order on the phone/));
    expect(tabs[1]).toHaveAccessibleName(expect.stringMatching(/^2 Cook it in the kitchen/));
    expect(tabs[2]).toHaveAccessibleName(expect.stringMatching(/^3 Watch the dashboard/));
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    for (const tab of tabs) expect(tab).toHaveClass("min-h-11");

    const kitchen = screen.getByRole("tab", { name: /Cook it in the kitchen/ });
    fireEvent.click(kitchen);
    expect(kitchen).toHaveAttribute("aria-selected", "true");
    expect(tabs[0]).toHaveAttribute("aria-selected", "false");
    const kitchenPanel = document.getElementById(kitchen.getAttribute("aria-controls")!)!;
    expect(kitchenPanel).toHaveAttribute("role", "tabpanel");
    expect(kitchenPanel).toHaveClass("flex");
    expect(kitchenPanel).not.toHaveClass("hidden");
    const phonePanel = document.getElementById(tabs[0].getAttribute("aria-controls")!)!;
    expect(phonePanel).toHaveClass("hidden", "lg:flex");
  });

  it("shows the selected step's hint under the steps (for phones, where the cards hide it)", () => {
    renderWithStore(<DemoStage />);
    const hint = screen.getByTestId("demo-step-hint");
    expect(hint).toHaveClass("sm:hidden");
    expect(hint).toHaveTextContent(/^Join Table 4/);
    fireEvent.click(screen.getByRole("tab", { name: /Cook it in the kitchen/ }));
    expect(hint).toHaveTextContent(/^Tap Start cooking/);
  });

  it("Reset demo resets the store, remounts the three frames and says so", () => {
    const reset = vi.spyOn(BrowserStore.prototype, "reset");
    renderWithStore(<DemoStage />);
    const old = screen.getByTitle("Kitchen board");
    fireEvent.click(screen.getByRole("button", { name: "Reset demo" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByTitle("Kitchen board")).not.toBe(old);
    expect(screen.getByRole("status")).toHaveTextContent("Demo reset. Fresh data loaded.");
  });

  it("View code links to the repo in a new tab", () => {
    renderWithStore(<DemoStage />);
    const link = screen.getByRole("link", { name: "View code" });
    expect(link).toHaveAttribute("href", REPO_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("each pane opens full screen in a new tab", () => {
    renderWithStore(<DemoStage />);
    const link = screen.getByRole("link", { name: "Open Kitchen board full screen" });
    expect(link).toHaveAttribute("href", "/kitchen");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("follows the language toggle", () => {
    renderWithStore(<DemoStage />);
    act(() => setLang("bm"));
    expect(screen.getByRole("tab", { name: /Pesan di telefon/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set semula demo" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Demo langsung");
  });
});
