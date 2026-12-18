import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ActionButton } from "@/components/action-button";
import { LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Notification } from "@/lib/models";

export const dynamic = "force-dynamic";

type Item = { _id: unknown; title?: string; message?: string; link?: string; readAt?: Date; createdAt: Date };

export default async function Notifications() {
  const me = await currentUser();
  if (!me) redirect("/login");
  await connectDb();
  const items: Item[] = await Notification.find({ userId: me.id }).sort({ createdAt: -1 }).limit(100).lean();
  const unread = items.filter(i => !i.readAt).length;
  return (
    <>
      <PageHeader
        title="Inbox"
        subtitle={unread ? `${unread} unread` : "You are all caught up"}
        action={unread ? <ActionButton action="/api/notifications" body={{}} label="Mark all read" success="Marked as read" /> : undefined}
      />
      <div className="panel">
        {items.length === 0 && <div className="empty">Nothing here yet. Feedback, new assignments and schedule changes will appear here.</div>}
        {items.map(item => (
          <article className={`notice ${item.readAt ? "" : "unread"}`} key={String(item._id)}>
            <div>
              <strong>{item.link ? <Link href={item.link}>{item.title}</Link> : item.title}</strong>
              {item.message && <p>{item.message.length > 240 ? `${item.message.slice(0, 240)}…` : item.message}</p>}
              <span className="metric-note"><LocalTime value={new Date(item.createdAt).toISOString()} /></span>
            </div>
            {!item.readAt && <ActionButton action="/api/notifications" body={{ id: String(item._id) }} label="Mark read" className="plain-button row-link" />}
          </article>
        ))}
      </div>
    </>
  );
}
