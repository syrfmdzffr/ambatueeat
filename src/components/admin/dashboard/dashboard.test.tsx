import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LANG_STORAGE_KEY } from "@/i18n/use-lang";
import { renderAdmin } from "@/test/render-admin";
import { AdminHome } from "../admin-home";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ push: vi.fn(), replace: nav.replace, back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  localStorage.clear();
  nav.replace.mockClear();
});
afterEach(() => vi.restoreAllMocks());

const tile = (name: string | RegExp) => screen.getByRole("region", { name });
const pill = (name: string) => screen.getByRole("button", { name });

async function setup() {
  const r = renderAdmin(<AdminHome />, { role: "Owner" });
  await screen.findByRole("region", { name: "Sales today" });
  return r;
}

async function choose(name: string, salesHeading: string) {
  fireEvent.click(pill(name));
  await screen.findByRole("region", { name: salesHeading });
}

describe("Dashboard", () => {
  it("shows the four KPI tiles for today", async () => {
    const { store } = await setup();
    const insights = await store.getInsights({ preset: "today" });
    expect(screen.getByRole("heading", { level: 1, name: "Good evening, Asyraf" })).toBeInTheDocument();
    expect(screen.getByText(/Wednesday · Demo data/)).toBeInTheDocument();
    for (const name of ["Sales today", "Orders", "Avg prep time", "Avg bill per table"]) {
      expect(screen.getByRole("heading", { level: 3, name })).toBeInTheDocument();
    }
    expect(within(tile("Orders")).getByText(String(insights.kpis.orders))).toBeInTheDocument();
    expect(within(tile("Sales today")).getByText(/vs last Wed/)).toBeInTheDocument();
  });

  it("range pills switch the window", async () => {
    await setup();
    expect(pill("Today")).toHaveAttribute("aria-pressed", "true");
    await choose("7 days", "Sales, 7 days");
    expect(pill("7 days")).toHaveAttribute("aria-pressed", "true");
    expect(pill("Today")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("group", { name: "Date range" })).toBeInTheDocument();
  });

  it("the heatmap is a table with day and hour headers and counts", async () => {
    const { store } = await setup();
    const insights = await store.getInsights({ preset: "today" });
    const table = screen.getByRole("table", { name: /busiest/i });
    const days = within(table).getAllByRole("rowheader").map((h) => h.textContent);
    expect(days).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    const hours = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    const col = hours.indexOf("12p");
    expect(col).toBeGreaterThanOrEqual(0);
    const wed = within(table).getByRole("rowheader", { name: "Wed" }).closest("tr")!;
    const cell = within(wed).getAllByRole("cell")[col];
    expect(cell).toHaveTextContent(String(insights.heatmap[2][12]));
    expect(screen.getByText("Orders per hour, last 7 days", { selector: "p" })).toBeInTheDocument();
  });

  it("prep pills say their status in words", async () => {
    await setup();
    await choose("7 days", "Sales, 7 days");
    const prep = within(screen.getByRole("region", { name: "Prep time per dish" }));
    expect(prep.getByText("Three-Flavour Sea Bass").closest("li")).toHaveTextContent(/late/);
    const warn = prep.getByText("Pattaya Fried Rice");
    expect(warn.closest("li")).toHaveTextContent(/over/);
    expect(warn.closest("li")).not.toHaveTextContent(/late/);
  });

  it("pairs list names Nasi Lemak Ayam + Teh Tarik first", async () => {
    await setup();
    await choose("7 days", "Sales, 7 days");
    const pairs = within(screen.getByRole("region", { name: "Often ordered together" })).getAllByRole("listitem");
    expect(pairs[0]).toHaveTextContent("Nasi Lemak Ayam + Teh Tarik");
    expect(pairs[0]).toHaveTextContent(/In \d+% of Nasi Lemak Ayam orders/);
  });

  it("today has too few orders for prep and pairs, and says so", async () => {
    await setup();
    expect(screen.getByText(/Not enough orders yet/)).toBeInTheDocument();
    expect(screen.getByText(/No pairs yet/)).toBeInTheDocument();
  });

  it("30 days shows No earlier data", async () => {
    await setup();
    await choose("30 days", "Sales, 30 days");
    expect(within(tile("Sales, 30 days")).getByText("No earlier data")).toBeInTheDocument();
  });

  it("shows best and slowest sellers with their numbers", async () => {
    const { store } = await setup();
    const insights = await store.getInsights({ preset: "today" });
    const sellers = screen.getByRole("region", { name: "Best and slowest sellers" });
    const best = within(sellers).getByRole("list", { name: "Best sellers" });
    expect(within(best).getAllByRole("listitem")).toHaveLength(insights.sellers.best.length);
    expect(within(best).getAllByRole("listitem")[0]).toHaveTextContent(String(insights.sellers.best[0].qty));
    expect(within(sellers).getByRole("list", { name: "Slowest sellers" })).toBeInTheDocument();
  });

  it("PartTime is sent to live orders", async () => {
    renderAdmin(<AdminHome />, { role: "PartTime" });
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/admin/orders"));
    expect(screen.queryByRole("group", { name: "Date range" })).not.toBeInTheDocument();
  });

  it("BM labels", async () => {
    localStorage.setItem(LANG_STORAGE_KEY, "bm");
    renderAdmin(<AdminHome />, { role: "Owner" });
    expect(await screen.findByRole("button", { name: "Hari ini" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "Selamat petang, Asyraf" })).toBeInTheDocument();
  });
});
