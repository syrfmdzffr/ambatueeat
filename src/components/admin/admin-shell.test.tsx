import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderAdmin } from "@/test/render-admin";
import { AdminHome } from "./admin-home";
import { useBreadcrumbExtra } from "./admin-top-bar";
import { metadata as adminHomeMetadata } from "@/app/admin/page";

const nav = vi.hoisted(() => ({
  pathname: "/admin/menu",
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, replace: nav.replace, back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

/** jsdom cannot navigate; stop link clicks from trying (and logging "not implemented"). */
function blockNavigation(e: MouseEvent) {
  if ((e.target as Element | null)?.closest?.("a[href]")) e.preventDefault();
}

beforeEach(() => {
  nav.pathname = "/admin/menu";
  nav.push.mockClear();
  nav.replace.mockClear();
  localStorage.clear();
  document.addEventListener("click", blockNavigation);
});
afterEach(() => document.removeEventListener("click", blockNavigation));

function adminNav() {
  return screen.getByRole("navigation", { name: "Admin" });
}

describe("AdminShell", () => {
  it("sidebar marks the current page", () => {
    renderAdmin(<p>Page</p>, { withShell: true });
    const menu = within(adminNav()).getByRole("link", { name: "Menu items" });
    expect(menu).toHaveAttribute("aria-current", "page");
    expect(menu).toHaveAttribute("href", "/admin/menu");
    expect(within(adminNav()).getByRole("link", { name: "Categories" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("main")).toHaveTextContent("Page");
    expect(screen.getByRole("main")).toHaveAttribute("id", "admin-main");
  });

  it("the role switcher changes the sidebar", () => {
    renderAdmin(<p>Page</p>, { withShell: true });
    expect(screen.getByRole("link", { name: "+ Add menu item" })).toHaveAttribute("href", "/admin/menu/new");
    fireEvent.click(screen.getByRole("radio", { name: "Part-time" }));
    const links = within(adminNav());
    expect(links.queryByRole("link", { name: "Menu items" })).not.toBeInTheDocument();
    expect(links.queryByRole("link", { name: "Staff" })).not.toBeInTheDocument();
    expect(links.getByRole("link", { name: "Live orders" })).toBeInTheDocument();
    expect(links.getByRole("link", { name: "Kitchen" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "+ Add menu item" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open kitchen" })).toHaveAttribute("href", "/kitchen");
    // PartTime can neither open invoices nor filter dishes: no search box.
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
  });

  it("breadcrumb shows where you are", () => {
    function Extra() {
      useBreadcrumbExtra("New item");
      return null;
    }
    const { rerender } = renderAdmin(<p>Page</p>, { withShell: true });
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(crumbs).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Admin", "Menu items"]);
    expect(within(crumbs).getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
    expect(within(crumbs).getByText("Menu items")).toHaveAttribute("aria-current", "page");

    nav.pathname = "/admin/menu/new";
    rerender(<Extra />);
    expect(within(crumbs).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Admin",
      "Menu items",
      "New item",
    ]);
    expect(within(crumbs).getByRole("link", { name: "Menu items" })).toHaveAttribute("href", "/admin/menu");

    // The page leaving takes its crumb with it.
    nav.pathname = "/admin/menu";
    rerender(<p>Page</p>);
    expect(within(crumbs).getAllByRole("listitem")).toHaveLength(2);
  });

  it("narrow screens: the menu button opens the drawer and a link closes it", async () => {
    renderAdmin(<p>Page</p>, { withShell: true });
    const open = screen.getByRole("button", { name: "Open menu" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(open);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("open");
    expect(open).toHaveAttribute("aria-expanded", "true");
    const link = within(dialog).getByRole("link", { name: "Categories" });
    expect(link).toHaveAttribute("href", "/admin/categories");
    fireEvent.click(link);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(open).toHaveAttribute("aria-expanded", "false");

    open.focus(); // a real click focuses the button
    fireEvent.click(open);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Close menu" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(open).toHaveFocus());

    // The close button and a backdrop click close it too.
    fireEvent.click(open);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close menu" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(open);
    fireEvent.click(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("search opens an invoice or filters dishes", () => {
    renderAdmin(<p>Page</p>, { withShell: true });
    const box = within(screen.getByRole("search")).getByRole("searchbox", { name: "Search orders or dishes" });
    fireEvent.change(box, { target: { value: "a041" } });
    fireEvent.submit(box);
    expect(nav.push).toHaveBeenLastCalledWith("/admin/history/A-041");
    fireEvent.change(box, { target: { value: "teh" } });
    fireEvent.submit(box);
    expect(nav.push).toHaveBeenLastCalledWith("/admin/menu?q=teh");
    fireEvent.change(box, { target: { value: "   " } });
    fireEvent.submit(box);
    expect(nav.push).toHaveBeenCalledTimes(2);
  });

  it("/admin sends a PartTime to Live orders", async () => {
    nav.pathname = "/admin";
    renderAdmin(<AdminHome />, { role: "PartTime" });
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/admin/orders"));
    expect(screen.queryByRole("link", { name: /Menu items/ })).not.toBeInTheDocument();
  });

  it("/admin shows the Owner a card per section", () => {
    nav.pathname = "/admin";
    renderAdmin(<AdminHome />);
    expect(nav.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
    for (const [name, href] of [
      ["Live orders", "/admin/orders"],
      ["Order history", "/admin/history"],
      ["Kitchen", "/kitchen"],
      ["Tables & QR", "/admin/tables"],
      ["Menu items", "/admin/menu"],
      ["Categories", "/admin/categories"],
      ["Promotions", "/admin/promotions"],
      ["Staff", "/admin/staff"],
    ]) {
      expect(screen.getByRole("link", { name: new RegExp(`^${name}`) })).toHaveAttribute("href", href);
    }
    expect(screen.getByText("Sales charts and insights are coming soon.")).toBeInTheDocument();
  });

  it("the top bar sticks only on wide screens, and focused fields scroll clear of it", () => {
    const wrapper = () => screen.getByRole("banner").parentElement!;
    // jsdom has no layout: report the wrapper as a 100px sticky bar, as the lg: classes make it.
    const observers: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: ResizeObserverCallback) {
          observers.push(cb);
        }
        observe() {}
        disconnect() {}
      },
    );
    const realStyle = window.getComputedStyle;
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) =>
      el.querySelector(":scope > header") ? ({ position: "sticky" } as CSSStyleDeclaration) : realStyle(el, pseudo),
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 100 } as DOMRect);
    try {
      const { unmount } = renderAdmin(<p>Page</p>, { withShell: true });
      // On a phone the bar wraps to three rows: it scrolls away instead of covering the screen.
      expect(wrapper().className.split(/\s+/)).not.toContain("sticky");
      expect(wrapper().className.split(/\s+/)).toContain("lg:sticky");
      expect(document.documentElement.style.scrollPaddingTop).toBe("108px");
      unmount();
      expect(document.documentElement.style.scrollPaddingTop).toBe("");
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("breadcrumb links are 44px targets", () => {
    nav.pathname = "/admin/menu/new";
    renderAdmin(<p>Page</p>, { withShell: true });
    const crumbs = within(screen.getByRole("navigation", { name: "Breadcrumb" })).getAllByRole("link");
    expect(crumbs.length).toBeGreaterThan(0);
    for (const link of crumbs) expect(link.className.split(/\s+/)).toContain("min-h-11");
  });

  it("the search box gets its own row on a phone", () => {
    renderAdmin(<p>Page</p>, { withShell: true });
    expect(screen.getByRole("search").className.split(/\s+/)).toContain("basis-full");
  });

  it("/admin's tab title has the same suffix as the other admin pages", () => {
    // The layout's title template does not reach a page in the layout's own segment.
    expect(adminHomeMetadata.title).toBe("Dashboard · Admin · AmbatueEat");
  });

  it("the shell is hidden when printing", () => {
    renderAdmin(<p>Page</p>, { withShell: true });
    expect(adminNav().closest(".print\\:hidden")).not.toBeNull();
    expect(screen.getByRole("banner").closest(".print\\:hidden")).not.toBeNull();
    expect(screen.getByRole("main").closest(".print\\:hidden")).toBeNull();
  });
});
