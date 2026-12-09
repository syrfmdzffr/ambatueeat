// The admin's navigation as data: the sidebar groups, which item is current, the breadcrumb and
// where the search box goes. Pure functions, so the role rules here are unit tested.
import {
  BadgePercent,
  ChefHat,
  Clock,
  FileBarChart,
  History,
  LayoutDashboard,
  LayoutGrid,
  QrCode,
  UtensilsCrossed,
  Users,
  type LucideIcon,
} from "lucide-react";
import { formatOrderId } from "@/domain/order-status";
import { can, type Permission } from "@/domain/permissions";
import type { Lang, Role } from "@/domain/types";
import { t, type DictKey } from "@/i18n/dict";

export interface AdminNavItem {
  href: string;
  labelKey: DictKey;
  icon: LucideIcon;
  permission: Permission;
}

export interface AdminNavGroup {
  titleKey: DictKey;
  items: AdminNavItem[];
}

/** The mockup's groups, plus Order history. Reports is Owner only (permission `reports`). */
export const ADMIN_NAV: readonly AdminNavGroup[] = [
  {
    titleKey: "navOverview",
    items: [
      { href: "/admin", labelKey: "navDashboard", icon: LayoutDashboard, permission: "dashboard" },
      { href: "/admin/reports", labelKey: "navReports", icon: FileBarChart, permission: "reports" },
    ],
  },
  {
    titleKey: "navService",
    items: [
      { href: "/admin/orders", labelKey: "navLiveOrders", icon: Clock, permission: "orders" },
      { href: "/admin/history", labelKey: "navHistory", icon: History, permission: "history" },
      { href: "/kitchen", labelKey: "navKitchen", icon: ChefHat, permission: "kitchen" },
      { href: "/admin/tables", labelKey: "navTables", icon: QrCode, permission: "tables" },
    ],
  },
  {
    titleKey: "navManage",
    items: [
      { href: "/admin/menu", labelKey: "navMenuItems", icon: UtensilsCrossed, permission: "menu" },
      { href: "/admin/categories", labelKey: "navCategories", icon: LayoutGrid, permission: "menu" },
      { href: "/admin/promotions", labelKey: "navPromotions", icon: BadgePercent, permission: "promotions" },
      { href: "/admin/staff", labelKey: "navStaff", icon: Users, permission: "staff" },
    ],
  },
];

/** The groups with only the items `role` may open; a group left empty is dropped. */
export function navFor(role: Role | null): AdminNavGroup[] {
  return ADMIN_NAV.map((g) => ({ titleKey: g.titleKey, items: g.items.filter((i) => can(role, i.permission)) })).filter(
    (g) => g.items.length > 0,
  );
}

/**
 * The item for `pathname`: the longest href that equals it or is a prefix followed by "/".
 * "/admin" matches only itself, so it is never every page's parent.
 */
export function activeNavHref(pathname: string, groups: readonly AdminNavGroup[]): string | null {
  let best: string | null = null;
  for (const { href } of groups.flatMap((g) => g.items)) {
    const matches = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
    if (matches && (best === null || href.length > best.length)) best = href;
  }
  return best;
}

/** The first screen in sidebar order that `role` may open (where /admin sends a role without the dashboard). */
export function firstAllowedHref(role: Role | null): string | null {
  return navFor(role)[0]?.items[0]?.href ?? null;
}

export interface Crumb {
  label: string;
  href?: string;
}

/** ["Admin", section (linked unless last), extra]. A path outside the nav gives just ["Admin"]. */
export function breadcrumbFor(pathname: string, lang: Lang, extra?: string | null): Crumb[] {
  const crumbs: Crumb[] = [{ label: t("adminTitle", lang), href: "/admin" }];
  const href = activeNavHref(pathname, ADMIN_NAV);
  const item = ADMIN_NAV.flatMap((g) => g.items).find((i) => i.href === href);
  if (item) crumbs.push({ label: t(item.labelKey, lang), href: extra ? item.href : undefined });
  if (extra) crumbs.push({ label: extra });
  if (crumbs.length === 1) delete crumbs[0].href;
  return crumbs;
}

const ORDER_ID_RE = /^a-?(\d{3,})$/i;

/**
 * Where the search box goes: an order id ("A-041", "a041") opens its invoice when the role has
 * `history`; other text filters the menu items page when the role has `menu`; otherwise null.
 */
export function searchTarget(query: string, role: Role | null): string | null {
  const text = query.trim();
  if (text === "") return null;
  const m = ORDER_ID_RE.exec(text);
  if (m) return can(role, "history") ? `/admin/history/${formatOrderId(Number(m[1]))}` : null;
  return can(role, "menu") ? `/admin/menu?q=${encodeURIComponent(text)}` : null;
}

/** Whether the search box has anything to offer `role`. */
export function canSearch(role: Role | null): boolean {
  return can(role, "history") || can(role, "menu");
}
