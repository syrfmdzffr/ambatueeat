import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cx, focusRing } from "./cx";

export interface SidebarItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface SidebarGroup {
  title: string;
  items: SidebarItem[];
}

export interface SidebarProps {
  groups: SidebarGroup[];
  activeHref: string;
  /** Optional content above the groups (logo, venue name). */
  header?: ReactNode;
  /** Accessible name of the nav landmark. */
  label?: string;
  className?: string;
  /** Called when an item link is clicked (the nav drawer closes on it). */
  onNavigate?(): void;
}

/** Admin side navigation: small uppercase group titles, 44px items, active item on yellow. */
export function Sidebar({ groups, activeHref, header, label = "Admin", className, onNavigate }: SidebarProps) {
  return (
    <aside className={cx("flex w-60 shrink-0 flex-col gap-4 border-r border-line bg-bg p-3", className)}>
      {header}
      <nav aria-label={label} className="flex flex-col gap-4">
        {groups.map((group) => (
          <div key={group.title}>
            <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">
              {group.title}
            </p>
            <ul className="flex flex-col gap-0.5">
              {group.items.map(({ href, label: itemLabel, icon: Icon }) => {
                const active = href === activeHref;
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      onClick={onNavigate}
                      className={cx(
                        "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm",
                        focusRing,
                        active ? "bg-brand font-bold text-ink" : "font-medium text-ink hover:bg-surface",
                      )}
                    >
                      <Icon aria-hidden size={18} />
                      <span>{itemLabel}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}
