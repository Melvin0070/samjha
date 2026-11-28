import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/baloo-2";
import "./globals.css";

export const metadata: Metadata = {
  title: "Samjha · say your loan back before you sign it",
  description:
    "Samjha releases a microfinance loan only after the borrower says each term back aloud in Hindi, Bhojpuri or Maithili. A prototype by team Miruku.",
  applicationName: "Samjha",
};

export const viewport: Viewport = {
  themeColor: "#fff6ec",
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
