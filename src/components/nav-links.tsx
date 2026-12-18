"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell, BookOpen, ListTodo, Timer, CalendarClock, MessagesSquare, CalendarDays, ChartNoAxesCombined, CircleHelp, ClipboardCheck, Handshake, Home, KeyRound, ListChecks, LogOut, Menu, MessageCircleQuestion, NotebookPen, RotateCcw, QrCode, TrendingUp, Trophy, Users, School, Presentation } from "lucide-react";
import type { Role } from "@/lib/models";

type Item = { href: string; label: string; icon: typeof Bell; also?: string[]; count?: "unread" | "review" | "messages" };
type Group = { title?: string; items: Item[] };
type Counts = { unread: number; review: number; messages: number };

/** Each role gets its own menu, in the order they use it, with words that match what they do. */
/** The role's menu without the entries a cohort has switched off. */
function menu(role: Role, hide: string[] = []): Group[] {
  return fullMenu(role).map(group => ({ ...group, items: group.items.filter(item => !hide.includes(item.href)) }));
}

function fullMenu(role: Role): Group[] {
  if (role === "STUDENT") {
    return [
      { items: [{ href: "/dashboard", label: "Home", icon: Home }] },
      { title: "Learn", items: [
        { href: "/assignments", label: "Assignments", icon: ListChecks },
        { href: "/submissions", label: "My submissions", icon: ClipboardCheck },
        { href: "/progress", label: "My progress", icon: TrendingUp },
        { href: "/quizzes", label: "Quizzes", icon: CircleHelp },
        { href: "/curriculum", label: "Curriculum", icon: BookOpen },
        { href: "/sheets", label: "Problem sheets", icon: ListTodo },
        { href: "/study", label: "Study room", icon: Timer },
        { href: "/revision", label: "Revision", icon: RotateCcw },
        { href: "/journal", label: "Mistake journal", icon: NotebookPen },
      ] },
      { title: "Class", items: [
        { href: "/calendar", label: "Sessions", icon: CalendarDays, also: ["/sessions"] },
        { href: "/attend", label: "Check in", icon: QrCode },
        { href: "/doubts", label: "Doubts", icon: MessageCircleQuestion },
        { href: "/messages", label: "Messages", icon: MessagesSquare, count: "messages" },
        { href: "/office-hours", label: "Office hours", icon: CalendarClock },
        { href: "/mocks", label: "Mock interviews", icon: Handshake },
        { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
      ] },
    ];
  }
  return [
    { items: [{ href: "/dashboard", label: "Home", icon: Home }] },
    { title: "Teach", items: [
      { href: "/calendar", label: "Sessions", icon: CalendarDays, also: ["/sessions", "/attendance", "/attend"] },
      { href: "/assignments", label: "Assignments", icon: ListChecks },
      { href: "/submissions", label: "Review queue", icon: ClipboardCheck, count: "review" },
      { href: "/quizzes", label: "Quizzes", icon: CircleHelp },
      { href: "/doubts", label: "Doubts", icon: MessageCircleQuestion },
      { href: "/messages", label: "Messages", icon: MessagesSquare, count: "messages" },
      { href: "/office-hours", label: "Office hours", icon: CalendarClock },
      { href: "/mocks", label: "Mock interviews", icon: Handshake },
      { href: "/curriculum", label: "Curriculum", icon: BookOpen },
      { href: "/sheets", label: "Problem sheets", icon: ListTodo },
    ] },
    { title: "Track", items: [
      { href: "/cohorts", label: "Cohorts", icon: School },
      ...(role === "ADMIN" ? [{ href: "/instructors", label: "Instructors", icon: Presentation }] : []),
      { href: "/students", label: "Students", icon: Users, also: ["/people"] },
      { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
      { href: "/analytics", label: "Analytics", icon: ChartNoAxesCombined },
    ] },
  ];
}

/** The four destinations a role reaches for most; everything else sits behind "More" on a phone. */
const PRIMARY: Record<Role, string[]> = {
  STUDENT: ["/dashboard", "/assignments", "/attend", "/calendar"],
  INSTRUCTOR: ["/dashboard", "/calendar", "/submissions", "/assignments"],
  ADMIN: ["/dashboard", "/cohorts", "/students", "/submissions"],
};
const SHORT: Record<string, string> = { "/submissions": "Review", "/calendar": "Sessions" };

function useActive() {
  const pathname = usePathname();
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  return { pathname, isActive: (item: Item) => under(item.href) || Boolean(item.also?.some(under)) };
}

function NavItem({ item, active, counts, label, onNavigate }: { item: Item; active: boolean; counts: Counts; label?: string; onNavigate?: () => void }) {
  const Icon = item.icon;
  const count = item.count ? counts[item.count] : 0;
  return (
    <Link href={item.href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined} onClick={onNavigate}>
      <Icon aria-hidden="true" />
      {label ?? item.label}
      {count > 0 && <span className="badge" aria-label={item.count === "unread" ? `${count} unread` : `${count} waiting`}>{count > 99 ? "99+" : count}</span>}
    </Link>
  );
}

/** The full grouped menu, used in the desktop sidebar and inside the phone's "More" sheet. */
export function NavLinks({ role, counts, hide, onNavigate }: { role: Role; counts: Counts; hide?: string[]; onNavigate?: () => void }) {
  const { isActive } = useActive();
  return (
    <>
      {menu(role, hide).map((group, index) => (
        <div key={group.title ?? index} role="group" aria-label={group.title}>
          {group.title && <div className="nav-group" aria-hidden="true">{group.title}</div>}
          <div className="nav">{group.items.map(item => <NavItem key={item.href} item={item} active={isActive(item)} counts={counts} onNavigate={onNavigate} />)}</div>
        </div>
      ))}
    </>
  );
}

/** Phone navigation: four main destinations and a "More" sheet holding the rest. */
export function MobileNav({ role, counts, name, hide }: { role: Role; counts: Counts; name: string; hide?: string[] }) {
  const { pathname, isActive } = useActive();
  const sheet = useRef<HTMLDialogElement>(null);
  const all = menu(role, hide).flatMap(group => group.items);
  const primary = PRIMARY[role].map(href => all.find(item => item.href === href)!).filter(Boolean);
  const inMore = all.some(item => !primary.includes(item) && isActive(item));
  // Close the sheet whenever the page changes.
  useEffect(() => { sheet.current?.close(); }, [pathname]);

  return (
    <>
      <nav className="mobile-bar" aria-label="Main">
        {primary.map(item => <NavItem key={item.href} item={item} active={isActive(item)} counts={counts} label={SHORT[item.href]} />)}
        <button type="button" className={inMore ? "active" : undefined} aria-haspopup="dialog" onClick={() => sheet.current?.showModal()}>
          <Menu aria-hidden="true" />More
        </button>
      </nav>
      <dialog ref={sheet} className="more-sheet" aria-label="Menu" onClick={event => { if (event.target === sheet.current) sheet.current?.close(); }}>
        <div className="sheet-user"><div className="avatar">{name[0]}</div><div><strong>{name}</strong><br /><span>{role.toLowerCase()}</span></div></div>
        <NavLinks role={role} counts={counts} hide={hide} onNavigate={() => sheet.current?.close()} />
        <div className="sheet-actions">
          <Link className="button secondary" href="/change-password"><KeyRound aria-hidden="true" />Password</Link>
          <form action="/api/auth/logout" method="post"><button className="button secondary"><LogOut aria-hidden="true" />Sign out</button></form>
        </div>
      </dialog>
    </>
  );
}
