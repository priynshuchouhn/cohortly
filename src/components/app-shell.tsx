import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "./logo";
import Link from "next/link";
import { Bell, Search } from "lucide-react";
import { UserMenu } from "./user-menu";
import type { SessionUser } from "@/lib/auth";
import { MobileNav, NavLinks } from "./nav-links";
import { LiveRefresh } from "./live-refresh";
import { StudyMini } from "./study-mini";
import { ConfirmHost } from "./confirm";

type Counts = { unread: number; review: number; messages: number };

export function AppShell({ user, counts, hide = [], children }: { user: SessionUser; counts: Counts; hide?: string[]; children: React.ReactNode }) {
  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <LiveRefresh counts={counts} />
      <ConfirmHost />
      <aside className="sidebar">
        <Link href="/dashboard" className="brand"><Logo />Cohortly</Link>
        <nav aria-label="Main"><NavLinks role={user.role} counts={counts} hide={hide} /></nav>
      </aside>
      <header className="mobile-top">
        <Link href="/dashboard" className="brand"><Logo />Cohortly</Link>
        <div className="mobile-top-actions">
        <Link href="/search" className="inbox" aria-label="Search"><Search size={22} /></Link>
        <ThemeToggle />
        <Link href="/notifications" className="inbox" aria-label={counts.unread ? `Inbox, ${counts.unread} unread` : "Inbox"}>
          <Bell size={22} />{counts.unread > 0 && <span className="badge" aria-hidden="true">{counts.unread > 99 ? "99+" : counts.unread}</span>}
        </Link>
        <UserMenu name={user.name} role={user.role} email={user.email} compact />
        </div>
      </header>
      <header className="app-top">
        <form action="/search" className="top-search" role="search">
          <Search size={16} aria-hidden="true" />
          <input name="q" type="search" placeholder="Search" aria-label="Search" minLength={2} maxLength={80} />
        </form>
        {user.role === "STUDENT" && <StudyMini variant="pill" />}
        <ThemeToggle />
        <Link href="/notifications" className="inbox" aria-label={counts.unread ? `Inbox, ${counts.unread} unread` : "Inbox"} title="Inbox">
          <Bell size={20} />{counts.unread > 0 && <span className="badge" aria-hidden="true">{counts.unread > 99 ? "99+" : counts.unread}</span>}
        </Link>
        <UserMenu name={user.name} role={user.role} email={user.email} />
      </header>
      <main className="main" id="main">{children}</main>
      {user.role === "STUDENT" && <StudyMini variant="fab" />}
      <MobileNav role={user.role} counts={counts} name={user.name} hide={hide} />
    </div>
  );
}
