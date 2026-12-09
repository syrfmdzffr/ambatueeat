import { UtensilsCrossed } from "lucide-react";
import { HomeLinks, HomeTagline } from "@/components/home/home-links";
import { LangToggle } from "@/components/ui/lang-toggle";

// Real mode's home: the staff screens. In demo mode next.config.ts redirects / to /demo.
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
          <HomeTagline />
        </div>
        <HomeLinks />
      </div>
    </main>
  );
}
