import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { cx, focusRing } from "./cx";

export interface TabBarItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Small count shown on the icon (e.g. cart items). Hidden when 0 or missing. */
  badge?: number;
}

export interface TabBarProps {
  items: TabBarItem[];
  activeHref: string;
  /** Accessible name of the nav landmark. */
  label?: string;
  className?: string;
}

/** Phone bottom navigation: icon above label; the active icon sits in a yellow pill. */
export function TabBar({ items, activeHref, label = "Main", className }: TabBarProps) {
  return (
    <nav aria-label={label} className={cx("border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]", className)}>
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map(({ href, label: itemLabel, icon: Icon, badge }) => {
          const active = href === activeHref;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] leading-4",
                  focusRing,
                  active ? "font-bold text-ink" : "font-medium text-muted hover:text-ink",
                )}
              >
                <span
                  className={cx(
                    "relative flex h-7 w-14 items-center justify-center rounded-full",
                    active && "bg-brand",
                  )}
                >
                  <Icon aria-hidden size={20} strokeWidth={active ? 2.4 : 2} />
                  {badge ? (
                    <span
                      aria-hidden
                      className="absolute -top-1 right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-ink px-1 text-[10px] font-bold text-white"
                    >
                      {badge}
                    </span>
                  ) : null}
                </span>
                <span>{itemLabel}</span>
                {badge ? <span className="sr-only">({badge})</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
