// /demo: the one-screen live demo (demo mode only). A real restaurant never shows it: in real
// mode this route is a 404. isDemoMode() is fixed at build time, so this reads no request data.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoStage } from "@/components/demo/demo-stage";
import { isDemoMode } from "@/lib/env";

export const metadata: Metadata = {
  title: "Live demo · AmbatueEat",
};

export default function DemoPage() {
  if (!isDemoMode()) notFound();
  return <DemoStage />;
}
