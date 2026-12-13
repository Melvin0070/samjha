import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/anek-devanagari/wdth.css";
import "@fontsource-variable/onest";
import "./globals.css";
import { OfflineWorker } from "@/client/offline-worker";

export const metadata: Metadata = {
  title: "Samjha · say your loan back before you sign it",
  description:
    "Samjha releases a microfinance loan only after the borrower says each term back aloud in Hindi, Bhojpuri or Maithili. A prototype by team Miruku.",
  applicationName: "Samjha",
};

export const viewport: Viewport = {
  themeColor: "#f5f5f2",
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <OfflineWorker build={process.env.NODE_ENV === "production" ? (process.env.NEXT_PUBLIC_BUILD_ID ?? "unknown") : null} />
      </body>
    </html>
  );
}
