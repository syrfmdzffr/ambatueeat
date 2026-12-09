import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/admin-shell";

export const metadata: Metadata = {
  title: { template: "%s · Admin · AmbatueEat", default: "Admin · AmbatueEat" },
};

// The admin frame. It reads no request data: the shell loads who is signed in, and each page wraps
// itself in <StaffGate>. The API checks every request on the server.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
