"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, CalendarDays, ChartNoAxesCombined, Bell, ClipboardCheck, LayoutDashboard, ListChecks, Trophy, Users } from "lucide-react";
import type { Role } from "@/lib/models";

const nav = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, also: ["/sessions", "/attendance", "/attend"] },
  { href: "/assignments", label: "Assignments", icon: ListChecks },
  { href: "/submissions", label: "Evaluations", icon: ClipboardCheck },
  { href: "/curriculum", label: "Curriculum", icon: BookOpen },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { href: "/people", label: "People", icon: Users, staffOnly: true },
  { href: "/analytics", label: "Analytics", icon: ChartNoAxesCombined, staffOnly: true },
  { href: "/notifications", label: "Inbox", icon: Bell },
];

export function NavLinks({ role, unread = 0 }: { role: Role; unread?: number }) {
  const pathname = usePathname();
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  return (
    <>
      {nav.filter(n => !(n.staffOnly && role === "STUDENT")).map(({ href, label, icon: Icon, also }) => {
        const active = under(href) || Boolean(also?.some(under));
        return (
          <Link href={href} key={href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
            <Icon />
            {label}
            {href === "/notifications" && unread > 0 && <span className="badge" aria-label={`${unread} unread`}>{unread > 99 ? "99+" : unread}</span>}
          </Link>
        );
      })}
    </>
  );
}
