import Link from "next/link";
import { KeyRound, LogOut } from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { NavLinks } from "./nav-links";

export function AppShell({ user, unread, children }: { user: SessionUser; unread: number; children: React.ReactNode }) {
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/dashboard" className="brand"><span className="brand-mark">C</span>Cohortly</Link>
        <nav className="nav"><NavLinks role={user.role} unread={unread} /></nav>
        <div className="side-user">
          <div className="avatar">{user.name[0]}</div>
          <div><strong>{user.name}</strong><br /><span>{user.role.toLowerCase()}</span></div>
          <div className="side-actions">
            <Link href="/change-password" aria-label="Change password" title="Change password"><KeyRound size={17} /></Link>
            <form action="/api/auth/logout" method="post">
              <button aria-label="Sign out" title="Sign out" className="plain-button"><LogOut size={17} /></button>
            </form>
          </div>
        </div>
      </aside>
      <main className="main">{children}</main>
      <nav className="mobile-bar">
        <NavLinks role={user.role} unread={unread} />
        <form action="/api/auth/logout" method="post">
          <button className="plain-button mobile-signout"><LogOut />Sign out</button>
        </form>
      </nav>
    </div>
  );
}
