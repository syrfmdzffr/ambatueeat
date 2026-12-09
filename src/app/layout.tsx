import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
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
        {/* The mode is read from server env here (it is fixed at build time for prerendered pages)
            and handed to the client provider, which never reads DATABASE_URL itself. */}
        <StoreProvider demo={isDemoMode()}>{children}</StoreProvider>
      </body>
    </html>
  );
}
