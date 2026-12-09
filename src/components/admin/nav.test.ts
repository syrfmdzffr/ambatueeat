import { describe, expect, it } from "vitest";
import { t } from "@/i18n/dict";
import { activeNavHref, breadcrumbFor, firstAllowedHref, navFor, searchTarget } from "./nav";

const hrefs = (groups: ReturnType<typeof navFor>) => groups.flatMap((g) => g.items.map((i) => i.href));

describe("admin nav", () => {
  it("navFor Owner follows the mockup groups", () => {
    const groups = navFor("Owner");
    expect(groups.map((g) => t(g.titleKey, "en"))).toEqual(["Overview", "Service", "Manage"]);
    expect(hrefs(groups)).toEqual([
      "/admin",
      "/admin/reports",
      "/admin/orders",
      "/admin/history",
      "/kitchen",
      "/admin/tables",
      "/admin/menu",
      "/admin/categories",
      "/admin/promotions",
      "/admin/staff",
    ]);
  });

  it("navFor PartTime keeps Live orders and Kitchen only", () => {
    const groups = navFor("PartTime");
    expect(groups.map((g) => t(g.titleKey, "en"))).toEqual(["Service"]);
    expect(hrefs(groups)).toEqual(["/admin/orders", "/kitchen"]);
    expect(navFor(null)).toEqual([]);
  });

  it("FullTime sees everything but Staff", () => {
    expect(hrefs(navFor("FullTime"))).not.toContain("/admin/staff");
    expect(hrefs(navFor("FullTime"))).toContain("/admin/menu");
  });

  it("Reports is Owner only, under Overview", () => {
    expect(hrefs(navFor("FullTime"))).not.toContain("/admin/reports");
    expect(hrefs(navFor("PartTime"))).not.toContain("/admin/reports");
    expect(navFor("Owner")[0].items.map((i) => i.href)).toEqual(["/admin", "/admin/reports"]);
    expect(breadcrumbFor("/admin/reports", "en")).toEqual([{ label: "Admin", href: "/admin" }, { label: "Reports" }]);
  });

  it("activeNavHref uses the longest prefix", () => {
    const groups = navFor("Owner");
    expect(activeNavHref("/admin/history/A-041", groups)).toBe("/admin/history");
    expect(activeNavHref("/admin/menu/new", groups)).toBe("/admin/menu");
    expect(activeNavHref("/admin/menus", groups)).toBeNull();
    expect(activeNavHref("/admin", groups)).toBe("/admin");
    expect(activeNavHref("/admin/orders", groups)).toBe("/admin/orders");
    expect(activeNavHref("/admin/unknown", groups)).toBeNull();
  });

  it("firstAllowedHref is the role's first screen", () => {
    expect(firstAllowedHref("Owner")).toBe("/admin");
    expect(firstAllowedHref("PartTime")).toBe("/admin/orders");
    expect(firstAllowedHref(null)).toBeNull();
  });

  it("searchTarget", () => {
    expect(searchTarget("a041", "Owner")).toBe("/admin/history/A-041");
    expect(searchTarget("A-041", "Owner")).toBe("/admin/history/A-041");
    expect(searchTarget(" A-1234 ", "FullTime")).toBe("/admin/history/A-1234");
    expect(searchTarget("A-041", "PartTime")).toBeNull();
    expect(searchTarget("nasi lemak", "FullTime")).toBe("/admin/menu?q=nasi%20lemak");
    expect(searchTarget("nasi lemak", "PartTime")).toBeNull();
    expect(searchTarget("  ", "Owner")).toBeNull();
  });

  it("breadcrumbFor names the section and the extra", () => {
    expect(breadcrumbFor("/admin/menu/new", "en", "New item")).toEqual([
      { label: "Admin", href: "/admin" },
      { label: "Menu items", href: "/admin/menu" },
      { label: "New item" },
    ]);
    expect(breadcrumbFor("/admin/menu", "en")).toEqual([{ label: "Admin", href: "/admin" }, { label: "Menu items" }]);
    expect(breadcrumbFor("/admin/categories", "bm")).toEqual([
      { label: "Pentadbir", href: "/admin" },
      { label: "Kategori" },
    ]);
  });
});
