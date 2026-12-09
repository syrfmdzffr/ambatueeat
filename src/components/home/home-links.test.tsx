import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { setLang } from "@/i18n/use-lang";
import { HomeLinks } from "./home-links";

afterEach(() => {
  act(() => setLang("en"));
  localStorage.clear();
});

describe("HomeLinks", () => {
  it("real-mode home links staff to the kitchen and admin, and tells diners to scan", () => {
    render(<HomeLinks />);
    expect(screen.getByRole("link", { name: /Kitchen/ })).toHaveAttribute("href", "/kitchen");
    expect(screen.getByRole("link", { name: /Dashboard/ })).toHaveAttribute("href", "/admin");
    expect(screen.getByText("Diners: scan the QR code on your table to order.")).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).not.toContain("/demo");

    act(() => setLang("bm"));
    expect(screen.getByText("Pelanggan: imbas kod QR di meja anda untuk memesan.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Dapur/ })).toHaveAttribute("href", "/kitchen");
  });
});
