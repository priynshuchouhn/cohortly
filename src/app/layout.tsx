import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
export const metadata: Metadata = {
  title: "Cohortly — DSA program operations",
  description: "Institution-managed DSA learning and cohort operations",
  appleWebApp: { capable: true, title: "Cohortly", statusBarStyle: "default" },
  icons: { icon: [{ url: "/brand/logo.svg", type: "image/svg+xml" }, { url: "/brand/logo-512.png", type: "image/png", sizes: "512x512" }], apple: "/pwa-icon/180" },
};
export const viewport: Viewport = { themeColor: "#0f766e", width: "device-width", initialScale: 1 };
export default function RootLayout({ children }: { children: React.ReactNode }) { return <html lang="en" className={inter.variable}><body>{children}<Toaster richColors position="top-right" /></body></html>; }
