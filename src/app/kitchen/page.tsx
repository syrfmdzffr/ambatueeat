import type { Metadata } from "next";
import { KitchenBoard } from "@/components/kitchen/kitchen-board";
import { StaffGate } from "@/components/staff/staff-gate";
import type { Role } from "@/domain/types";

export const metadata: Metadata = { title: "Kitchen · AmbatueEat" };

const KITCHEN_ROLES: readonly Role[] = ["Owner", "FullTime", "PartTime"];

// Reads no request data: it prerenders with the board's loading state, and the board loads in effects.
export default function KitchenPage() {
  return (
    <main className="flex h-dvh flex-col">
      <StaffGate roles={KITCHEN_ROLES}>
        <KitchenBoard className="min-h-0 flex-1" />
      </StaffGate>
    </main>
  );
}
