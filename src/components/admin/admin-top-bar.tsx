"use client";
// The admin's top bar: the Menu button (below lg), the breadcrumb, the search box, the quick
// actions, then the RoleSwitcher (demo) or the staff name and Sign out (real), and the language.
import { Menu as MenuIcon, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { RoleSwitcher } from "@/components/staff/role-switcher";
import { useStaff } from "@/components/staff/staff-context";
import { Button, buttonClass } from "@/components/ui/button";
import { cx, focusRing } from "@/components/ui/cx";
import { LangToggle } from "@/components/ui/lang-toggle";
import type { SidebarGroup } from "@/components/ui/sidebar";
import { t, type Lang } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { activeNavHref, breadcrumbFor, canSearch, navFor, searchTarget } from "./nav";
import { NavDrawer } from "./nav-drawer";

// ---------------------------------------------------------------------------
// The breadcrumb's last crumb (an order id, a dish name), set by the page that is showing.

export interface BreadcrumbExtraStore {
  get(): string | null;
  set(label: string | null): void;
  subscribe(fn: () => void): () => void;
}

export function createBreadcrumbExtraStore(): BreadcrumbExtraStore {
  let value: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(label) {
      if (label === value) return;
      value = label;
      for (const fn of [...listeners]) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** Outside an <AdminShell> (page tests) the crumb goes nowhere. */
const noExtra = createBreadcrumbExtraStore();
export const BreadcrumbExtraContext = createContext<BreadcrumbExtraStore>(noExtra);

/** Pages call this to name the last crumb; it is cleared when the page unmounts or passes null. */
export function useBreadcrumbExtra(label: string | null): void {
  const store = useContext(BreadcrumbExtraContext);
  useEffect(() => {
    store.set(label);
    return () => store.set(null);
  }, [store, label]);
}

function useBreadcrumbExtraValue(): string | null {
  const store = useContext(BreadcrumbExtraContext);
  return useSyncExternalStore(store.subscribe, store.get, () => null);
}

// ---------------------------------------------------------------------------

/** The logo tile: a yellow "A" on black, and the name. Links to /admin. */
export function AdminLogo({ onNavigate }: { onNavigate?(): void }) {
  return (
    <Link
      href="/admin"
      onClick={onNavigate}
      className={cx("flex min-h-11 items-center gap-2.5 rounded-xl px-2", focusRing)}
    >
      <span
        aria-hidden
        className="flex size-8.5 items-center justify-center rounded-[10px] bg-ink text-base font-extrabold text-brand"
      >
        A
      </span>
      <span className="text-base font-extrabold">AmbatueEat</span>
    </Link>
  );
}

/** The sidebar groups for the signed-in role, with labels in `lang`. */
export function sidebarGroups(role: Parameters<typeof navFor>[0], lang: Lang): SidebarGroup[] {
  return navFor(role).map((g) => ({
    title: t(g.titleKey, lang),
    items: g.items.map((i) => ({ href: i.href, label: t(i.labelKey, lang), icon: i.icon })),
  }));
}

function Breadcrumb({ lang }: { lang: Lang }) {
  const pathname = usePathname();
  const extra = useBreadcrumbExtraValue();
  const crumbs = breadcrumbFor(pathname, lang, extra);
  return (
    <nav aria-label={t("breadcrumb", lang)} className="min-w-0">
      <ol className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li
              key={`${i}-${c.label}`}
              className="flex items-center gap-1.5 not-first:before:content-['/'_/_''] before:select-none"
            >
              {c.href ? (
                <Link
                  href={c.href}
                  className={cx("inline-flex min-h-11 items-center rounded underline-offset-2 hover:underline", focusRing)}
                >
                  {c.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className={cx(last && "font-bold text-ink")}>
                  {c.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function SearchBox({ lang }: { lang: Lang }) {
  const router = useRouter();
  const staff = useStaff();
  const [query, setQuery] = useState("");
  const inputId = useId();
  const role = staff.staff?.role ?? null;
  if (!canSearch(role)) return null;

  function submit(e: FormEvent) {
    e.preventDefault();
    const target = searchTarget(query, role);
    if (target) router.push(target);
  }

  return (
    <form role="search" onSubmit={submit} className="min-w-0 basis-full sm:basis-auto">
      <label
        htmlFor={inputId}
        className="flex min-h-11 items-center gap-2 rounded-[10px] border border-line bg-bg px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink sm:w-60"
      >
        <Search aria-hidden size={16} className="shrink-0 text-muted" />
        <span className="sr-only">{t("adminSearch", lang)}</span>
        <input
          id={inputId}
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("adminSearch", lang)}
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
        />
      </label>
    </form>
  );
}

function StaffBadge({ lang }: { lang: Lang }) {
  const staff = useStaff();
  if (staff.demo) return <RoleSwitcher />;
  if (staff.status !== "signedIn" || !staff.staff) return null;
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm font-bold">{staff.staff.name}</span>
      <Button variant="ghost" onClick={() => void staff.signOut()}>
        {t("signOut", lang)}
      </Button>
    </div>
  );
}

export function AdminTopBar() {
  const [lang] = useLang();
  const staff = useStaff();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerId = useId();
  const role = staff.staff?.role ?? null;
  const groups = sidebarGroups(role, lang);
  const close = () => setDrawerOpen(false);

  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-line bg-bg px-4 py-3 lg:px-8">
      <Button
        variant="ghost"
        className="min-w-11 px-0 lg:hidden"
        aria-label={t("openMenu", lang)}
        aria-expanded={drawerOpen}
        aria-controls={drawerOpen ? drawerId : undefined}
        onClick={() => setDrawerOpen(true)}
      >
        <MenuIcon aria-hidden size={20} />
      </Button>
      <Breadcrumb lang={lang} />
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <SearchBox lang={lang} />
        {staff.can("kitchen") ? (
          <Link href="/kitchen" className={buttonClass({ variant: "outline" })}>
            {t("openKitchen", lang)}
          </Link>
        ) : null}
        {staff.can("menu") ? (
          <Link href="/admin/menu/new" className={buttonClass({ variant: "primary", className: "font-extrabold" })}>
            {t("addMenuItem", lang)}
          </Link>
        ) : null}
        <StaffBadge lang={lang} />
        <LangToggle />
      </div>
      {drawerOpen ? (
        <NavDrawer
          id={drawerId}
          groups={groups}
          activeHref={activeNavHref(pathname, navFor(role)) ?? ""}
          header={<AdminLogo onNavigate={close} />}
          lang={lang}
          onClose={close}
        />
      ) : null}
    </header>
  );
}

/** What the top bar shows while the pathname is not known yet (prerender of a dynamic route). */
export function AdminTopBarFallback() {
  return <header aria-hidden className="min-h-[69px] border-b border-line bg-bg" />;
}
