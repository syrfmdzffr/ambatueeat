"use client";
// The real-mode home page's body: the staff screens, and a note pointing diners at their table's QR.
// (Demo mode never shows it: next.config.ts redirects / to /demo there.)
import { ChefHat, ChevronRight, LayoutDashboard, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cx, focusRing } from "@/components/ui/cx";
import { t, type DictKey } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";

const links: { href: string; titleKey: DictKey; textKey: DictKey; icon: LucideIcon }[] = [
  { href: "/kitchen", titleKey: "navKitchen", textKey: "homeKitchenText", icon: ChefHat },
  { href: "/admin", titleKey: "navDashboard", textKey: "homeAdminText", icon: LayoutDashboard },
];

/** The one-line pitch under the logo. */
export function HomeTagline() {
  const [lang] = useLang();
  return <p className="text-muted">{t("homeTagline", lang)}</p>;
}

/** Kitchen and Dashboard cards, then the diner note. */
export function HomeLinks() {
  const [lang] = useLang();
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {links.map(({ href, titleKey, textKey, icon: Icon }) => (
          <li key={href}>
            <Card className="overflow-hidden transition-colors hover:border-ink">
              <Link href={href} className={cx("flex min-h-11 items-center gap-4 rounded-2xl p-4", focusRing)}>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50">
                  <Icon aria-hidden size={22} />
                </span>
                <span className="flex flex-1 flex-col">
                  <span className="font-bold">{t(titleKey, lang)}</span>
                  <span className="text-sm text-muted">{t(textKey, lang)}</span>
                </span>
                <ChevronRight aria-hidden size={20} className="text-muted" />
              </Link>
            </Card>
          </li>
        ))}
      </ul>
      <p className="text-center text-sm text-muted">{t("homeDinerNote", lang)}</p>
    </div>
  );
}
