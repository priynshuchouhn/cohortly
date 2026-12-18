"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import toast from "react-hot-toast";
import { Timer } from "lucide-react";

const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

/**
 * The running focus timer, shown everywhere except the Study room itself: a pill in the
 * desktop header, a round floating button on phones. Tapping it goes back to the Study room.
 */
export function StudyMini({ variant }: { variant: "pill" | "fab" }) {
  const pathname = usePathname();
  const away = !pathname.startsWith("/study");
  const ref = useRef<HTMLAnchorElement>(null);
  const [focus, setFocus] = useState<{ endsAt: number; minutes: number } | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!away) return;
    let live = true;
    fetch("/api/study/focus", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(f => { if (live) setFocus(f?.endsAt ? f : null); }).catch(() => {});
    return () => { live = false; };
  }, [pathname, away]);

  useEffect(() => {
    if (!away || !focus) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t < focus.endsAt) return;
      clearInterval(timer);
      setFocus(null);
      // Both variants are mounted; only the one on screen closes the block and says so.
      if (!ref.current?.getClientRects().length) return;
      void fetch("/api/study/focus", { method: "DELETE" });
      toast.success("Focus block done. Time for a break.");
      try {
        if (document.visibilityState !== "visible" && "Notification" in window && Notification.permission === "granted") new Notification("Focus block done", { body: "Time for a break.", tag: "cohortly-study" });
      } catch { /* not supported here */ }
    };
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [away, focus]);

  if (!away || !focus || !now || now >= focus.endsAt) return null;
  const left = focus.endsAt - now;
  const label = `Focus timer, ${clock(left)} left. Open the Study room`;
  if (variant === "pill") return <Link ref={ref} href="/study" className="study-mini pill-timer" aria-label={label} title="Open the Study room"><Timer size={16} aria-hidden="true" /><span>{clock(left)}</span></Link>;
  const R = 26, C = 2 * Math.PI * R;
  return (
    <Link ref={ref} href="/study" className="study-mini fab-timer" aria-label={label}>
      <svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r={R} className="ring" /><circle cx="30" cy="30" r={R} className="ring-on" strokeDasharray={C} strokeDashoffset={C * (left / (focus.minutes * 60_000))} transform="rotate(-90 30 30)" /></svg>
      <span>{clock(left)}</span>
    </Link>
  );
}
