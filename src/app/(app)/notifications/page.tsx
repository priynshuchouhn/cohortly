import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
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
    <>
      <PageHeader title="Inbox" subtitle={unread ? `${unread} unread` : "You are all caught up"} />
      <InboxList key={`${rows[0]?._id ?? "none"}:${rows.length}:${unread}`} items={rows.map(r => ({ id: String(r._id), title: r.title || "Notification", message: r.message || undefined, link: r.link || undefined, type: r.type, read: Boolean(r.readAt), at: new Date(r.createdAt).toISOString() }))} />
    </>
  );
}
