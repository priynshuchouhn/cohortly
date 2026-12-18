import { Logo } from "./logo";
import Link from "next/link";
import { Bell } from "lucide-react";
import { UserMenu } from "./user-menu";
import type { SessionUser } from "@/lib/auth";
import { MobileNav, NavLinks } from "./nav-links";

type Counts = { unread: number; review: number };

export function AppShell({ user, counts, children }: { user: SessionUser; counts: Counts; children: React.ReactNode }) {
  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <aside className="sidebar">
        <Link href="/dashboard" className="brand"><Logo />Cohortly</Link>
        <nav aria-label="Main"><NavLinks role={user.role} counts={counts} /></nav>
      </aside>
      <header className="mobile-top">
        <Link href="/dashboard" className="brand"><Logo />Cohortly</Link>
        <div className="mobile-top-actions">
        <Link href="/notifications" className="inbox" aria-label={counts.unread ? `Inbox, ${counts.unread} unread` : "Inbox"}>
          <Bell size={22} />{counts.unread > 0 && <span className="badge" aria-hidden="true">{counts.unread > 99 ? "99+" : counts.unread}</span>}
        </Link>
        <UserMenu name={user.name} role={user.role} email={user.email} compact />
        </div>
      </header>
      <header className="app-top">
        <Link href="/notifications" className="inbox" aria-label={counts.unread ? `Inbox, ${counts.unread} unread` : "Inbox"} title="Inbox">
          <Bell size={20} />{counts.unread > 0 && <span className="badge" aria-hidden="true">{counts.unread > 99 ? "99+" : counts.unread}</span>}
        </Link>
        <UserMenu name={user.name} role={user.role} email={user.email} />
      </header>
      <main className="main" id="main">{children}</main>
      <MobileNav role={user.role} counts={counts} name={user.name} />
    </div>
  );
}
