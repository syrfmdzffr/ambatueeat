import { render, screen, waitFor } from "@testing-library/react";
import QRCode from "qrcode";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DiningTable } from "@/domain/types";
import { renderAdmin } from "@/test/render-admin";
import { TableQr, useQrBase } from "./table-qr";
import { Tables } from "./tables";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/tables",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const TABLE: DiningTable = { id: "table-3", name: "Table 3", qrToken: "abc23defgh", status: "Available", archived: false };

function Harness() {
  const { base } = useQrBase();
  return base ? <TableQr table={TABLE} base={base} /> : null;
}

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_BASE_URL", undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("TableQr", () => {
  it("QR points at PUBLIC_BASE_URL, not the browser origin, when set", async () => {
    expect(window.location.origin).toBe("http://localhost:3000");
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_BASE_URL", "https://eat.example.my");
    const toString = vi.spyOn(QRCode, "toString");
    render(<Harness />);
    const img = await screen.findByRole("img", { name: "QR code for Table 3" });
    await waitFor(() => expect(img.getAttribute("src") ?? "").toMatch(/^data:image\/svg\+xml/));
    expect(toString).toHaveBeenCalledWith("https://eat.example.my/t/abc23defgh", expect.objectContaining({ type: "svg", margin: 1 }));
    expect(screen.getByRole("figure")).toHaveTextContent("https://eat.example.my/t/abc23defgh");
    expect(screen.getByRole("figure")).toHaveTextContent("Table 3");
  });

  it("falls back to the browser origin", async () => {
    const toString = vi.spyOn(QRCode, "toString");
    render(<Harness />);
    await waitFor(() => expect(toString).toHaveBeenCalled());
    expect(toString.mock.calls[0][0]).toBe("http://localhost:3000/t/abc23defgh");
    expect(screen.getByRole("figure")).toHaveTextContent("http://localhost:3000/t/abc23defgh");
  });

  it("warns when the QR would point at localhost", async () => {
    const warning = /Phones can't open localhost/;
    const first = renderAdmin(<Tables />);
    expect(await screen.findByText(warning)).toBeInTheDocument();
    first.unmount();

    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_BASE_URL", "https://eat.example.my");
    renderAdmin(<Tables />);
    await screen.findAllByRole("img", { name: /^QR code for/ });
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });
});
