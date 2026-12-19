"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell, BookOpen, CalendarClock, CalendarDays, CalendarX, CheckCheck, ClipboardCheck, CircleHelp, Handshake, ListChecks, Megaphone,
  MessageCircleQuestion, MessagesSquare, TrendingUp, UserPlus, Users, AlarmClock, ChevronRight,
} from "lucide-react";
import { LocalTime } from "@/components/date-time-input";

export type InboxItem = { id: string; title: string; message?: string; link?: string; type?: string; read: boolean; at: string };

// Each kind of notice gets its own icon and a short label, so the list can be scanned without reading every title.
const KINDS: Record<string, { icon: typeof Bell; label: string; tone: string }> = {
  EVALUATION: { icon: ClipboardCheck, label: "Feedback", tone: "green" },
  PEER_REVIEW: { icon: Users, label: "Peer review", tone: "green" },
  ASSIGNMENT: { icon: ListChecks, label: "Assignment", tone: "blue" },
  QUIZ: { icon: CircleHelp, label: "Quiz", tone: "blue" },
  RESOURCE: { icon: BookOpen, label: "Resource", tone: "blue" },
  PROBLEM_OPEN: { icon: BookOpen, label: "Practice", tone: "blue" },
  SESSION: { icon: CalendarDays, label: "Session", tone: "amber" },
  REMINDER: { icon: AlarmClock, label: "Reminder", tone: "amber" },
  ATTENDANCE: { icon: CalendarDays, label: "Attendance", tone: "amber" },
  ABSENCE: { icon: CalendarX, label: "Absence", tone: "amber" },
  OFFICE: { icon: CalendarClock, label: "Office hours", tone: "amber" },
  ANNOUNCEMENT: { icon: Megaphone, label: "Announcement", tone: "violet" },
  DISCUSSION: { icon: MessageCircleQuestion, label: "Doubt", tone: "violet" },
  MESSAGE: { icon: MessagesSquare, label: "Message", tone: "violet" },
  MOCK: { icon: Handshake, label: "Mock interview", tone: "violet" },
  JOIN: { icon: UserPlus, label: "Cohort", tone: "green" },
  DIGEST: { icon: TrendingUp, label: "Weekly summary", tone: "grey" },
};
const OTHER = { icon: Bell, label: "Notice", tone: "grey" };

const markRead = (id?: string) => fetch("/api/notifications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(id ? { id } : {}), keepalive: true }).catch(() => null);

export function InboxList({ items: initial }: { items: InboxItem[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [only, setOnly] = useState<"all" | "unread">("all");
  const unread = items.filter(i => !i.read).length;
  const shown = only === "unread" ? items.filter(i => !i.read) : items;

  function read(id: string) {
    setItems(list => list.map(i => (i.id === id ? { ...i, read: true } : i)));
    void markRead(id).then(() => router.refresh());
  }
  function readAll() {
    setItems(list => list.map(i => ({ ...i, read: true })));
    void markRead().then(() => router.refresh());
  }

  return (
    <section className="panel inbox" aria-label="Notifications">
      <div className="inbox-bar">
        <div className="segmented" role="group" aria-label="Show">
          <button type="button" aria-pressed={only === "all"} onClick={() => setOnly("all")}>All</button>
          <button type="button" aria-pressed={only === "unread"} onClick={() => setOnly("unread")}>Unread{unread > 0 && <span className="badge">{unread}</span>}</button>
        </div>
        {unread > 0 && <button type="button" className="plain-button link inbox-all" onClick={readAll}><CheckCheck size={16} aria-hidden="true" /> Mark all read</button>}
      </div>
      {shown.length === 0
        ? <div className="empty"><h2>{only === "unread" && items.length ? "You are all caught up" : "Nothing here yet"}</h2><p>{only === "unread" && items.length ? "No unread notifications." : "Feedback, new assignments and schedule changes will appear here."}</p></div>
        : <ul className="inbox-list">{shown.map(item => {
            const kind = KINDS[item.type ?? ""] ?? OTHER;
            const Icon = kind.icon;
            const body = (
              <>
                <span className={`inbox-icon tone-${kind.tone}`} aria-hidden="true"><Icon size={18} /></span>
                <span className="inbox-text">
                  <span className="inbox-meta"><span className={`inbox-kind tone-${kind.tone}`}>{kind.label}</span><LocalTime value={item.at} /></span>
                  <strong>{item.title}</strong>
                  {item.message && <span className="inbox-body">{item.message.length > 240 ? `${item.message.slice(0, 240)}…` : item.message}</span>}
                </span>
              </>
            );
            return (
              <li key={item.id} className={item.read ? undefined : "unread"}>
                {item.link
                  ? <Link href={item.link} className="inbox-main" onClick={() => { if (!item.read) read(item.id); }}>{body}<ChevronRight className="inbox-go" size={18} aria-hidden="true" /></Link>
                  : <div className="inbox-main">{body}</div>}
                {!item.read && <button type="button" className="inbox-read" onClick={() => read(item.id)} aria-label={`Mark "${item.title}" as read`} title="Mark as read"><span aria-hidden="true" /></button>}
              </li>
            );
          })}</ul>}
    </section>
  );
}
