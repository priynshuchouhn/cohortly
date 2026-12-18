import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { LocalTime } from "@/components/date-time-input";
import { MessageBox } from "@/components/message-box";
import { currentUser } from "@/lib/auth";
import { HttpError } from "@/lib/http";
import { thread } from "@/lib/messages";

export const dynamic = "force-dynamic";

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const { id } = await params;
  const talk = await thread(me, id).catch(error => { if (error instanceof HttpError) notFound(); throw error; });
  return (
    <>
      <PageHeader title={talk.other.name} subtitle={talk.other.note ? `${talk.other.note} · private conversation` : "Private conversation"} back={{ href: "/messages", label: "Messages" }} />
      <section className="panel msg-thread" aria-label={`Conversation with ${talk.other.name}`}>
        {talk.notes.length === 0
          ? <p className="metric-note" style={{ margin: 0 }}>No messages yet. Say hello, or ask your question straight away.</p>
          : <ol className="msg-notes">{talk.notes.map(n => (
              <li key={n.id} className={n.mine ? "mine" : undefined}>
                <p>{n.body}</p>
                <span>{n.mine ? "You" : talk.other.name.split(" ")[0]} · <LocalTime value={n.at} /></span>
              </li>
            ))}</ol>}
        <MessageBox to={talk.other.id} />
      </section>
    </>
  );
}
