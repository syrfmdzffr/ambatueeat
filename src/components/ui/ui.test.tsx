import { act, fireEvent, render, screen } from "@testing-library/react";
import { Home, ShoppingBag } from "lucide-react";
import { afterEach, describe, expect, it } from "vitest";
import { useLang } from "@/i18n/use-lang";
import { Button } from "./button";
import { Card } from "./card";
import { LangToggle } from "./lang-toggle";
import { Price } from "./price";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";
import { Tag } from "./tag";

afterEach(() => {
  localStorage.clear();
});

describe("Button", () => {
  it("primary has the brand background and black text", () => {
    render(<Button variant="primary">Pay</Button>);
    const btn = screen.getByRole("button", { name: "Pay" });
    expect(btn.className).toContain("bg-brand");
    expect(btn.className).toContain("text-ink");
    expect(btn).toHaveAttribute("type", "button");
  });

  it("dark and outline variants", () => {
    render(
      <>
        <Button variant="dark">D</Button>
        <Button variant="outline">O</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "D" }).className).toContain("bg-ink");
    expect(screen.getByRole("button", { name: "O" }).className).toContain("border-[1.5px]");
  });
});

describe("Tag, Card, Price", () => {
  it("renders tones", () => {
    render(
      <>
        <Tag tone="brand">Halal</Tag>
        <Tag tone="danger">Spicy</Tag>
      </>,
    );
    expect(screen.getByText("Halal").className).toContain("bg-brand-50");
    expect(screen.getByText("Spicy").className).toContain("bg-red-50");
  });

  it("Card renders children", () => {
    render(<Card>Hello</Card>);
    expect(screen.getByText("Hello")).toBeInTheDocument();
  });

  it("Price renders RM", () => {
    render(<Price sen={1290} />);
    expect(screen.getByText("RM 12.90")).toBeInTheDocument();
  });
});

describe("TabBar", () => {
  it("marks the active item with aria-current", () => {
    render(
      <TabBar
        activeHref="/demo/cart"
        items={[
          { href: "/demo", label: "Menu", icon: Home },
          { href: "/demo/cart", label: "Cart", icon: ShoppingBag, badge: 2 },
        ]}
      />,
    );
    const cart = screen.getByRole("link", { name: /Cart/ });
    expect(cart).toHaveAttribute("aria-current", "page");
    expect(cart).toHaveAttribute("href", "/demo/cart");
    expect(screen.getByRole("link", { name: /Menu/ })).not.toHaveAttribute("aria-current");
    expect(screen.getByText("2")).toBeInTheDocument();
  });
});

describe("Sidebar", () => {
  it("renders groups and marks the active item", () => {
    render(
      <Sidebar
        activeHref="/admin/menu"
        groups={[
          {
            title: "Manage",
            items: [
              { href: "/admin", label: "Overview", icon: Home },
              { href: "/admin/menu", label: "Menu", icon: ShoppingBag },
            ],
          },
        ]}
      />,
    );
    expect(screen.getByText("Manage")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Menu/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /Overview/ })).not.toHaveAttribute("aria-current");
  });
});

function LangProbe() {
  const [lang] = useLang();
  return <p data-testid="probe">{lang}</p>;
}

describe("LangToggle", () => {
  it("defaults to en, switches and persists bm, and syncs other components", () => {
    render(
      <>
        <LangToggle />
        <LangProbe />
      </>,
    );
    expect(screen.getByTestId("probe")).toHaveTextContent("en");
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "BM" }));
    });
    expect(screen.getByTestId("probe")).toHaveTextContent("bm");
    expect(localStorage.getItem("ambatueeat:lang")).toBe("bm");
    expect(screen.getByRole("button", { name: "BM" })).toHaveAttribute("aria-pressed", "true");
  });

  it("sets the document language to ms or en when switching", () => {
    render(<LangToggle />);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "BM" }));
    });
    expect(document.documentElement.lang).toBe("ms");
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "EN" }));
    });
    expect(document.documentElement.lang).toBe("en");
  });

  it("reads a stored language after mount", () => {
    localStorage.setItem("ambatueeat:lang", "bm");
    render(<LangProbe />);
    expect(screen.getByTestId("probe")).toHaveTextContent("bm");
  });
});
