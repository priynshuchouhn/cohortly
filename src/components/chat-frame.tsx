"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { LocalTime } from "./date-time-input";

type Person = { id: string; name: string; note?: string };
type Talk = Person & { last: string; lastAt: string; lastMine: boolean; unread: number };

const initials = (name: string) => name.split(" ").filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join("");

/** The two-pane Messages screen: people on the left, the open conversation on the right. */
export function ChatFrame({ talks, people, student, children }: { talks: Talk[]; people: Person[]; student: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const openId = path.startsWith("/messages/") ? path.split("/")[2] : null;
  const [q, setQ] = useState("");
  const match = (p: Person) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase());
  const started = new Set(talks.map(t => t.id));
  const shown = talks.filter(match);
  const fresh = people.filter(p => !started.has(p.id)).filter(match);
  const nobody = talks.length === 0 && people.length === 0;
  return (
    <div className={`chat${openId ? " chat-open" : ""}`}>
      <aside className="chat-list" aria-label="Conversations">
        {talks.length + people.length > 6 && (
          <label className="chat-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Find a person</span>
            <input type="search" placeholder={student ? "Find an instructor" : "Find a student"} value={q} onChange={e => setQ(e.target.value)} />
          </label>
        )}
        <div className="chat-people">
          {shown.map(t => {
            const unread = t.id === openId ? 0 : t.unread;
            return (
              <Link key={t.id} href={`/messages/${t.id}`} className={`chat-person${t.id === openId ? " active" : ""}${unread ? " unread" : ""}`} aria-current={t.id === openId ? "page" : undefined}>
                <span className="chat-avatar" aria-hidden="true">{initials(t.name)}</span>
                <span className="chat-person-text"><strong>{t.name}</strong><span>{t.lastMine ? "You: " : ""}{t.last}</span></span>
                <span className="chat-person-side"><LocalTime value={t.lastAt} time={false} />{unread > 0 && <span className="badge" aria-label={`${unread} unread`}>{unread}</span>}</span>
              </Link>
            );
          })}
          {fresh.length > 0 && <h3>{talks.length ? (student ? "Other instructors" : "Not written to yet") : student ? "Your instructors" : "Your students"}</h3>}
          {fresh.map(p => (
            <Link key={p.id} href={`/messages/${p.id}`} className={`chat-person${p.id === openId ? " active" : ""}`} aria-current={p.id === openId ? "page" : undefined}>
              <span className="chat-avatar quiet" aria-hidden="true">{initials(p.name)}</span>
              <span className="chat-person-text"><strong>{p.name}</strong>{p.note && <span>{p.note}</span>}</span>
            </Link>
          ))}
          {nobody && <p className="chat-none">{student ? "Your cohort has no instructor to write to yet." : "You have no students to write to yet."}</p>}
          {!nobody && shown.length + fresh.length === 0 && <p className="chat-none">Nobody matches that name.</p>}
        </div>
      </aside>
      <section className="chat-main">{children}</section>
    </div>
  );
}
