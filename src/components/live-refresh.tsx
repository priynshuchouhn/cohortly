"use client";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import toast from "react-hot-toast";

type Counts = { unread: number; review: number; messages: number };
const EVERY = 15_000;

/**
 * Keeps an open page current without a reload: asks for the menu counts every few seconds while
 * the tab is visible, and when they change re-renders the page and announces a new notice.
 */
export function LiveRefresh({ counts }: { counts: Counts }) {
  const router = useRouter();
  const path = usePathname();
  const seen = useRef(counts);
  const here = useRef(path);
  const told = useRef<string | null>(null);
  useEffect(() => { seen.current = counts; }, [counts]);
  useEffect(() => { here.current = path; }, [path]);

  useEffect(() => {
    let stopped = false;
    async function tick() {
      if (document.visibilityState !== "visible") return;
      const r = await fetch("/api/live", { cache: "no-store" }).catch(() => null);
      if (!r?.ok || stopped) return;
      const now: Counts & { latest: { id: string; title: string; link: string } | null } = await r.json();
      const was = seen.current;
      if (now.unread === was.unread && now.review === was.review && now.messages === was.messages) return;
      // Say so once, unless they are already looking at the thing the notice points to.
      if (now.unread > was.unread && now.latest && now.latest.id !== told.current && now.latest.link !== here.current) {
        told.current = now.latest.id;
        toast(now.latest.title);
      }
      seen.current = { unread: now.unread, review: now.review, messages: now.messages };
      router.refresh();
    }
    const timer = setInterval(tick, EVERY);
    const onVisible = () => { if (document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [router]);
  return null;
}
