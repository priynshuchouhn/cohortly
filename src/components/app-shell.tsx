import Link from "next/link";
import { Bell, KeyRound, LogOut } from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { MobileNav, NavLinks } from "./nav-links";

type Counts = { unread: number; review: number };

export function AppShell({ user, counts, children }: { user: SessionUser; counts: Counts; children: React.ReactNode }) {
  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <aside className="sidebar">
        <Link href="/dashboard" className="brand"><span className="brand-mark">C</span>Cohortly</Link>
        <nav aria-label="Main"><NavLinks role={user.role} counts={counts} /></nav>
        <div className="side-user">
          <Link href="/profile" className="side-who" title="My profile">
            <div className="avatar" aria-hidden="true">{user.name[0]}</div>
            <div><strong>{user.name}</strong><br /><span>{user.role.toLowerCase()}</span></div>
          </Link>
          <div className="side-actions">
            <Link href="/change-password" aria-label="Change password" title="Change password"><KeyRound size={17} /></Link>
            <form action="/api/auth/logout" method="post">
              <button aria-label="Sign out" title="Sign out" className="plain-button"><LogOut size={17} /></button>
            </form>
          </div>
        </div>
      </aside>
      <header className="mobile-top">
        <Link href="/dashboard" className="brand"><span className="brand-mark">C</span>Cohortly</Link>
        <Link href="/notifications" className="inbox" aria-label={counts.unread ? `Inbox, ${counts.unread} unread` : "Inbox"}>
          <Bell size={22} />{counts.unread > 0 && <span className="badge" aria-hidden="true">{counts.unread > 99 ? "99+" : counts.unread}</span>}
        </Link>
      </header>
      <main className="main" id="main">{children}</main>
      <MobileNav role={user.role} counts={counts} name={user.name} />
    </div>
  );
}
