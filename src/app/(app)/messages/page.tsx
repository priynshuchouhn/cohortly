import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { contacts, threads } from "@/lib/messages";

export const dynamic = "force-dynamic";

export default async function MessagesPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  const student = me.role === "STUDENT";
  const [open, everyone] = await Promise.all([threads(me), contacts(me)]);
  const started = new Set(open.map(t => t.id));
  const fresh = everyone.filter(c => !started.has(c.id));
  return (
    <>
      <PageHeader title="Messages" subtitle={student ? "Write privately to your instructors. Only you and they can read it." : "Private conversations with your students."} />
      <div className="msg-layout">
        <section className="panel" aria-labelledby="msg-open">
          <div className="panel-head"><h2 id="msg-open">Conversations</h2></div>
          {open.length === 0
            ? <div className="empty"><h2>No messages yet</h2><p>{fresh.length ? `Pick ${student ? "an instructor" : "a student"} from the list to start one.` : student ? "Your cohort has no instructor to write to yet." : "You have no students to write to yet."}</p></div>
            : <ul className="msg-threads">{open.map(t => (
                <li key={t.id}>
                  <Link href={`/messages/${t.id}`} className={t.unread ? "unread" : undefined}>
                    <span className="avatar" aria-hidden="true">{t.name[0]?.toUpperCase()}</span>
                    <span className="msg-thread-text"><strong>{t.name}</strong><span>{t.lastMine ? "You: " : ""}{t.last}</span></span>
                    <span className="msg-thread-side"><LocalTime value={t.lastAt} time={false} />{t.unread > 0 && <span className="badge" aria-label={`${t.unread} unread`}>{t.unread}</span>}</span>
                  </Link>
                </li>
              ))}</ul>}
        </section>
        <section className="panel" aria-labelledby="msg-new">
          <div className="panel-head"><h2 id="msg-new">{student ? "Your instructors" : "Start a conversation"}</h2></div>
          {fresh.length === 0
            ? <p className="metric-note" style={{ margin: 0 }}>{everyone.length ? "You already have a conversation with everyone you can write to." : "Nobody to write to yet."}</p>
            : <ul className="plain-list">{fresh.map(c => <li key={c.id}><Link className="link" href={`/messages/${c.id}`}>{c.name}</Link>{c.note && <span className="muted">{c.note}</span>}</li>)}</ul>}
        </section>
      </div>
    </>
  );
}
