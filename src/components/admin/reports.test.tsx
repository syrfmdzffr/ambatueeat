import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import AdminReportsPage, { metadata } from "@/app/admin/reports/page";
import { ADMIN_NOW, renderAdmin } from "@/test/render-admin";
import { Reports } from "./reports";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/reports",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const now = () => new Date(ADMIN_NOW);
const bodyRows = (name: string) =>
  within(within(screen.getByRole("table", { name })).getAllByRole("rowgroup")[1]).getAllByRole("row");

async function setup() {
  const r = renderAdmin(<div />);
  const spy = vi.spyOn(r.store, "getInsights");
  r.rerender(<Reports now={now} />);
  await screen.findByRole("table", { name: "Per day" });
  return { ...r, spy };
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("Reports", () => {
  it("defaults to the last 7 days and shows a per-day table", async () => {
    const { spy, store } = await setup();
    expect(screen.getByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
    expect(screen.getByLabelText("From")).toHaveValue("2026-12-03");
    expect(screen.getByLabelText("To")).toHaveValue("2026-12-09");
    // The pickers stop at today: a future day has no sales to report.
    expect(screen.getByLabelText("From")).toHaveAttribute("max", "2026-12-09");
    expect(screen.getByLabelText("To")).toHaveAttribute("max", "2026-12-09");
    expect(spy).toHaveBeenLastCalledWith({ from: "2026-12-03", to: "2026-12-09" });
    expect(bodyRows("Per day")).toHaveLength(7);
    const insights = await store.getInsights({ from: "2026-12-03", to: "2026-12-09" });
    expect(bodyRows("Per dish")).toHaveLength(insights.sellers.byItem.length);
    expect(within(screen.getByRole("region", { name: "Sales" })).getByText(/vs previous period/)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Prep time per dish" })).toBeInTheDocument();
  });

  it("runs a new range", async () => {
    const { spy } = await setup();
    fill("From", "2026-12-08");
    fireEvent.click(screen.getByRole("button", { name: "Run report" }));
    await waitFor(() => expect(bodyRows("Per day")).toHaveLength(2));
    expect(spy).toHaveBeenLastCalledWith({ from: "2026-12-08", to: "2026-12-09" });
  });

  it("refuses an inverted or too long range inline", async () => {
    const { spy } = await setup();
    const calls = spy.mock.calls.length;
    fill("From", "2026-12-10");
    fireEvent.click(screen.getByRole("button", { name: "Run report" }));
    expect(await screen.findByText(/Pick a start date on or before the end date/)).toBeInTheDocument();
    expect(screen.getByLabelText("To")).toHaveAttribute("aria-invalid", "true");
    fill("From", "2025-01-01");
    fireEvent.click(screen.getByRole("button", { name: "Run report" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(spy).toHaveBeenCalledTimes(calls);
    expect(bodyRows("Per day")).toHaveLength(7);
  });

  it("downloads the dishes CSV", async () => {
    await setup();
    let blob: Blob | null = null;
    const create = vi.fn((b: Blob) => {
      blob = b;
      return "blob:report";
    });
    const revoke = vi.fn();
    const original = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    onTestFinished(() => {
      Object.assign(URL, original);
    });
    let fileName = "";
    let href = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      fileName = this.download;
      href = this.getAttribute("href") ?? "";
    });

    fireEvent.click(screen.getByRole("button", { name: "Download dishes CSV" }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(fileName).toBe("ambatueeat-dishes-2026-12-03_2026-12-09.csv");
    expect(href).toBe("blob:report");
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await blob!.arrayBuffer());
    expect(text.startsWith("﻿Dish,")).toBe(true);
    expect(blob!.type).toBe("text/csv;charset=utf-8");
    await waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:report"));
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("FullTime sees the not-allowed notice", () => {
    renderAdmin(<AdminReportsPage />, { role: "FullTime" });
    expect(screen.getByText("Your role (Full-time) can't open this page.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(metadata.title).toBe("Reports");
  });
});
