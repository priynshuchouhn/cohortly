"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, KeyRound, LogOut, Settings, TrendingUp, UserRound } from "lucide-react";

/** The signed-in person, top right: their name and role, opening a small menu of account actions. */
export function UserMenu({ name, role, email, compact }: { name: string; role: string; email: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); } };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div className={`user-menu${compact ? " compact" : ""}`} ref={box}>
      <button type="button" className="user-menu-button" aria-expanded={open} aria-haspopup="true" aria-label={compact ? `Account menu for ${name}` : undefined} onClick={() => setOpen(v => !v)}>
        <span className="avatar" aria-hidden="true">{name[0]?.toUpperCase()}</span>
        {!compact && <span className="user-menu-who"><strong>{name}</strong><span>{role.toLowerCase()}</span></span>}
        {!compact && <ChevronDown size={16} aria-hidden="true" />}
      </button>
      {open && (
        <div className="user-menu-list" onClick={e => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}>
          <div className="user-menu-head"><strong>{name}</strong><span>{email}</span></div>
          <Link href="/profile"><UserRound size={16} aria-hidden="true" /> My profile</Link>
          {role === "STUDENT" && <Link href="/progress"><TrendingUp size={16} aria-hidden="true" /> My progress</Link>}
          <Link href="/settings"><Settings size={16} aria-hidden="true" /> Settings</Link>
          <Link href="/change-password"><KeyRound size={16} aria-hidden="true" /> Change password</Link>
          <form action="/api/auth/logout" method="post"><button className="plain-button"><LogOut size={16} aria-hidden="true" /> Sign out</button></form>
        </div>
      )}
    </div>
  );
}
