import type { Metadata } from "next";
import "./globals.css";
import { fontVariables } from "./fonts";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Rokkha — Flood intelligence and early warning for Bangladesh",
  description:
    "Daily district flood forecasts, satellite flood history and early warnings for Bangladesh, with flood-help requests and shared rescue coordination.",
  icons: {
    icon: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="bg-rk-page text-rk-ink antialiased min-h-screen selection:bg-rk-mist selection:text-rk-forest">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

