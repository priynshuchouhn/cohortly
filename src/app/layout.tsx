import "./globals.css";
import type { Metadata } from "next";
import { Toaster } from "sonner";
export const metadata: Metadata = { title: "Cohortly — DSA program operations", description: "Institution-managed DSA learning and cohort operations" };
export default function RootLayout({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}<Toaster richColors position="top-right" /></body></html>; }
