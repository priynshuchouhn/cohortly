import { redirect } from "next/navigation";
import { Bell, BellDot, CheckCheck, Mail } from "lucide-react";
import { InboxList } from "@/components/inbox-list";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Notification } from "@/lib/models";

export const dynamic = "force-dynamic";

type Row = { _id: unknown; title?: string; message?: string; link?: string; type?: string; readAt?: Date; createdAt: Date };

export default async function Notifications() {
  const me = await currentUser();
  if (!me) redirect("/login");
  await connectDb();
  const rows: Row[] = await Notification.find({ userId: me.id }).sort({ createdAt: -1 }).limit(100).lean();
  const unread = rows.filter(i => !i.readAt).length;
  return (
    <div className="dash inbox-page">
      <header className="dash-hero">
        <div className="dash-glow" aria-hidden="true" />
        <div>
          <span className="dash-date"><Bell aria-hidden="true" />Inbox</span>
          <h1>{unread ? `${unread} unread ${unread === 1 ? "notification" : "notifications"}` : "You are all caught up"}</h1>
          <p>Feedback, new work and schedule changes, newest first.</p>
        </div>
        <ul className="dash-chips">
          <li className={unread ? "warn" : undefined}>{unread ? <BellDot aria-hidden="true" /> : <CheckCheck aria-hidden="true" />}{unread ? `${unread} unread` : "Nothing unread"}</li>
          <li><Mail aria-hidden="true" />{rows.length}{rows.length === 100 ? " most recent" : " in all"}</li>
        </ul>
      </header>
      <InboxList key={`${rows[0]?._id ?? "none"}:${rows.length}:${unread}`} items={rows.map(r => ({ id: String(r._id), title: r.title || "Notification", message: r.message || undefined, link: r.link || undefined, type: r.type, read: Boolean(r.readAt), at: new Date(r.createdAt).toISOString() }))} />
    </div>
  );
}
