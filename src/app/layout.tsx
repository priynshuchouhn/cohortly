import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import { Toasts } from "@/components/toasts";
import { themeScript } from "@/lib/theme";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
export const metadata: Metadata = {
  title: "Cohortly — DSA program operations",
  description: "Institution-managed DSA learning and cohort operations",
  appleWebApp: { capable: true, title: "Cohortly", statusBarStyle: "default" },
  icons: { icon: [{ url: "/brand/logo.svg", type: "image/svg+xml" }, { url: "/brand/logo-512.png", type: "image/png", sizes: "512x512" }], apple: "/pwa-icon/180" },
};
export const viewport: Viewport = { themeColor: "#0f766e", width: "device-width", initialScale: 1 };
export default function RootLayout({ children }: { children: React.ReactNode }) { 
  // The theme is set on <html> by a tiny script before the first paint, so the attribute differs from what the server sent.
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body>
        <Script id="theme" strategy="beforeInteractive">{themeScript}</Script>
        {children}<Toasts />
      </body>
    </html>
  );
 }
