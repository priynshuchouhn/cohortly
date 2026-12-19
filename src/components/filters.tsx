"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";

type Field = HTMLInputElement | HTMLSelectElement;
const fields = (form: HTMLFormElement) => Array.from(form.elements).filter((el): el is Field => (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && Boolean(el.name));

/**
 * A filter bar that applies itself: choosing an option or ticking a box reloads the list straight away,
 * and typing in a search box reloads it a moment after the last key. The filters live in the address,
 * so a filtered list can still be bookmarked. Without JavaScript, Enter in a field submits the form as before.
 */
export function Filters({ path, children, active }: { path: string; children: React.ReactNode; active: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [busy, startTransition] = useTransition();

  const apply = () => {
    clearTimeout(timer.current);
    if (!form.current) return;
    const next = new URLSearchParams();
    // Leaving out the page number sends a changed filter back to page one.
    for (const [key, value] of new FormData(form.current)) if (typeof value === "string" && value.trim()) next.set(key, value.trim());
    const query = next.toString();
    startTransition(() => router.replace(query ? `${path}?${query}` : path, { scroll: false }));
  };

  // Arriving by a link (a status tile, Back, Clear) changes the address without touching the fields, so bring them in line.
  useEffect(() => {
    if (!form.current) return;
    for (const el of fields(form.current)) {
      if (el === document.activeElement) continue;
      const value = params.get(el.name) ?? "";
      if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = value === el.value;
      else el.value = value;
    }
  }, [params]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const changed = (e: React.FormEvent<HTMLFormElement>) => {
    const el = e.target;
    if (el instanceof HTMLInputElement && el.type !== "checkbox" && el.type !== "radio") {
      clearTimeout(timer.current);
      timer.current = setTimeout(apply, 350);
    } else apply();
  };

  const clear = () => {
    if (form.current) for (const el of fields(form.current)) { if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = false; else el.value = ""; }
    clearTimeout(timer.current);
    startTransition(() => router.replace(path, { scroll: false }));
  };

  return (
    <form ref={form} className="filters" action={path} method="get" role="search" aria-busy={busy} onInput={changed} onSubmit={e => { e.preventDefault(); apply(); }}>
      {children}
      {active && <button type="button" className="filter-clear" onClick={clear}><X aria-hidden="true" />Clear filters</button>}
      <span className="filter-busy" role="status">{busy ? "Updating…" : ""}</span>
    </form>
  );
}
