import { ChefHat, ChevronRight, LayoutDashboard, Smartphone, UtensilsCrossed, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cx, focusRing } from "@/components/ui/cx";
import { LangToggle } from "@/components/ui/lang-toggle";
import { Tag } from "@/components/ui/tag";

// Temporary index until the demo landing page lands (plan 6).
const links: { href: string; title: string; text: string; icon: LucideIcon }[] = [
  { href: "/demo", title: "Diner app", text: "Scan a table, order and pay on a phone.", icon: Smartphone },
  { href: "/kitchen", title: "Kitchen", text: "Live tickets from new to served.", icon: ChefHat },
  { href: "/admin", title: "Admin", text: "Menu, tables, staff and sales.", icon: LayoutDashboard },
];

export default function Home() {
  return (
    <main className="flex flex-1 flex-col bg-surface">
      <header className="flex items-center justify-end p-4">
        <LangToggle />
      </header>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-5 pb-16">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex size-16 items-center justify-center rounded-2xl bg-brand text-ink shadow-sm">
            <UtensilsCrossed aria-hidden size={30} strokeWidth={2.4} />
          </span>
          <h1 className="text-4xl font-extrabold tracking-tight">AmbatueEat</h1>
          <p className="text-muted">Order from the table, cook from the screen, run the shop from one place.</p>
          <Tag tone="brand">Demo build</Tag>
        </div>
        <ul className="flex flex-col gap-3">
          {links.map(({ href, title, text, icon: Icon }) => (
            <li key={href}>
              <Card className="overflow-hidden transition-colors hover:border-ink">
                <Link href={href} className={cx("flex min-h-11 items-center gap-4 rounded-2xl p-4", focusRing)}>
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50">
                    <Icon aria-hidden size={22} />
                  </span>
                  <span className="flex flex-1 flex-col">
                    <span className="font-bold">{title}</span>
                    <span className="text-sm text-muted">{text}</span>
                  </span>
                  <ChevronRight aria-hidden size={20} className="text-muted" />
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
