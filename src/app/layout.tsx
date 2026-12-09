import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { StaffProvider } from "@/components/staff/staff-context";
import { StoreProvider } from "@/data/store-provider";
import { isDemoMode } from "@/lib/env";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AmbatueEat",
  description:
    "Restaurant POS demo: scan a table QR, order, pay, and follow the order through the kitchen.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-bg font-sans text-ink">
        {/* isDemoMode() reads the flag next.config.ts fixes at build time, the same one the
            API routes use, and hands it to the client providers. */}
        <StoreProvider demo={isDemoMode()}>
          <StaffProvider demo={isDemoMode()}>{children}</StaffProvider>
        </StoreProvider>
      </body>
    </html>
  );
}
