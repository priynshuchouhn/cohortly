"use client";
import { Toaster } from "react-hot-toast";

/** Where success and error messages appear: top centre, so they never cover the account menu in the top-right corner. */
export function Toasts() {
  return (
    <Toaster
      position="top-center"
      gutter={10}
      containerStyle={{ top: 16 }}
      toastOptions={{
        duration: 4000,
        style: { background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: "var(--radius)", boxShadow: "var(--shadow-lg)", fontSize: 14, fontWeight: 500, padding: "12px 14px", maxWidth: 380 },
        success: { iconTheme: { primary: "#0f766e", secondary: "#ffffff" } },
        // Errors stay longer: they usually need reading twice.
        error: { duration: 6000, iconTheme: { primary: "#a11d1d", secondary: "#ffffff" } },
      }}
    />
  );
}
