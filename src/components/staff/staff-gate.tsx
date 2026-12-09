// Who may see a staff screen. Plan 4 replaces the body with the staff session and role check
// and keeps this signature.
import type { ReactNode } from "react";
import type { Role } from "@/domain/types";

export interface StaffGateProps {
  roles: readonly Role[];
  children: ReactNode;
}

export function StaffGate({ children }: StaffGateProps): ReactNode {
  // TODO(plan 4): check the staff session and role; renders children until then.
  return children;
}
