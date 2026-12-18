"use client";

import { useEffect } from "react";
import toast from "react-hot-toast";

const COLORS = ["#0f766e", "#f59e0b", "#2563eb", "#db2777", "#16a34a", "#7c3aed"];

/** A short burst of confetti. Skipped for people who ask their device for less motion. */
export function confetti() {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * ratio;
  canvas.height = window.innerHeight * ratio;
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100%", height: "100%", pointerEvents: "none", zIndex: "9999" });
  document.body.appendChild(canvas);
  context.scale(ratio, ratio);
  const pieces = Array.from({ length: 110 }, (_, i) => ({
    x: window.innerWidth / 2 + (Math.random() - 0.5) * 120, y: window.innerHeight * 0.32,
    vx: (Math.random() - 0.5) * 13, vy: -Math.random() * 11 - 4, size: 5 + Math.random() * 6, spin: Math.random() * Math.PI, vs: (Math.random() - 0.5) * 0.4, color: COLORS[i % COLORS.length],
  }));
  const started = performance.now();
  const frame = (now: number) => {
    const age = now - started;
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    context.globalAlpha = Math.max(0, 1 - age / 2200);
    for (const p of pieces) {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.spin += p.vs;
      context.save();
      context.translate(p.x, p.y);
      context.rotate(p.spin);
      context.fillStyle = p.color;
      context.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      context.restore();
    }
    if (age < 2200) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}

type Achievement = { key: string; message: string };

/**
 * Celebrates achievements the first time this browser sees them. What has already been
 * seen is kept in local storage under `scope`; the first visit only records, so old
 * achievements are not replayed (pass `seedFirst={false}` to celebrate on first sight).
 */
export function Celebrate({ scope, achievements, seedFirst = true }: { scope: string; achievements: Achievement[]; seedFirst?: boolean }) {
  const signature = achievements.map(a => a.key).join("|");
  useEffect(() => {
    const storageKey = `cohortly:seen:${scope}`;
    let seen: string[] | null = null;
    try { seen = JSON.parse(localStorage.getItem(storageKey) ?? "null"); } catch { /* unreadable storage is treated as a first visit */ }
    const fresh = seen ? achievements.filter(a => !seen!.includes(a.key)) : seedFirst ? [] : achievements;
    try { localStorage.setItem(storageKey, JSON.stringify([...new Set([...(seen ?? []), ...achievements.map(a => a.key)])])); } catch { /* private mode */ }
    if (!fresh.length) return;
    confetti();
    fresh.slice(0, 3).forEach((a, i) => setTimeout(() => toast.success(a.message, { duration: 6000 }), i * 500));
    // Re-run only when the set of achievements changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, signature]);
  return null;
}
