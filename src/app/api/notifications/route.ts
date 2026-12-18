import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Notification } from "@/lib/models";
import { route } from "@/lib/http";
import { notificationReadSchema } from "@/lib/validation";

export const GET = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  const [items, unread] = await Promise.all([
    Notification.find({ userId: user.id }).sort({ createdAt: -1 }).limit(100).lean(),
    Notification.countDocuments({ userId: user.id, readAt: null }),
  ]);
  return NextResponse.json({ items, unread });
});

/** Marks one notification read, or all of them when no id is given. */
export const POST = route(async req => {
  const user = await requireUser(req);
  const { id } = notificationReadSchema.parse(await req.json().catch(() => ({})));
  await connectDb();
  const query: Record<string, unknown> = { userId: user.id, readAt: null };
  if (id) query._id = id;
  const result = await Notification.updateMany(query, { readAt: new Date() });
  return NextResponse.json({ updated: result.modifiedCount });
});
