import { redirect } from "next/navigation";
import { ChatFrame } from "@/components/chat-frame";
import { PageHeader } from "@/components/page-header";
import { currentUser } from "@/lib/auth";
import { contacts, threads } from "@/lib/messages";

export const dynamic = "force-dynamic";

export default async function MessagesLayout({ children }: { children: React.ReactNode }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const student = me.role === "STUDENT";
  const [talks, people] = await Promise.all([threads(me), contacts(me)]);
  return (
    <div className="chat-page">
      <PageHeader title="Messages" subtitle={student ? "Write privately to your instructors. Only you and they can read it." : "Private conversations with your students."} />
      <ChatFrame student={student} talks={talks.map(t => ({ id: t.id, name: t.name, last: t.last, lastAt: t.lastAt, lastMine: t.lastMine, unread: t.unread }))} people={people.map(p => ({ id: p.id, name: p.name, note: p.note }))}>
        {children}
      </ChatFrame>
    </div>
  );
}
