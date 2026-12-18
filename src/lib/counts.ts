import { connectDb } from "./db";
import { markDelivered, unreadMessages } from "./messages";
import { Notification, Submission } from "./models";
import { REVIEWABLE, submissionScope } from "./services";
import type { SessionUser } from "./auth";

export type Counts = { unread: number; review: number; messages: number };

/** The numbers on the bell and in the menu: unread notices, work waiting for review, unread messages. */
export async function menuCounts(user: SessionUser): Promise<Counts> {
  await connectDb();
  const staff = user.role !== "STUDENT";
  const [unread, review, messages] = await Promise.all([
    Notification.countDocuments({ userId: user.id, readAt: null }),
    staff ? submissionScope(user).then(scope => Submission.countDocuments({ ...scope, status: { $in: REVIEWABLE } })) : 0,
    unreadMessages(user),
    markDelivered(user),
  ]);
  return { unread, review, messages };
}

/** The newest unread notice, so a page that is already open can announce it. */
export async function latestNotice(user: SessionUser) {
  await connectDb();
  const n = await Notification.findOne({ userId: user.id, readAt: null }).sort({ createdAt: -1 }).select("title link").lean() as { _id: unknown; title?: string; link?: string } | null;
  return n ? { id: String(n._id), title: n.title || "New notification", link: n.link || "" } : null;
}
