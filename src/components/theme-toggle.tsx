"use client";
import { Moon, Sun } from "lucide-react";
import { THEME_KEY } from "@/lib/theme";

/** Switches between the light and dark theme and remembers the choice on this device. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  function toggle() {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch { /* Private browsing: the choice lasts for this page only. */ }
  }
  // Both icons are rendered and the stylesheet shows the right one, so the server and the browser agree on the markup.
  return (
    <button type="button" className={`theme-toggle ${className}`.trim()} onClick={toggle} aria-label="Switch between light and dark theme" title="Light or dark theme">
      <Moon size={20} className="when-light" aria-hidden="true" />
      <Sun size={20} className="when-dark" aria-hidden="true" />
    </button>
  );
}
