import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { HttpError, route } from "@/lib/http";
import { pushEnabled, sendPush } from "@/lib/push";
import { pushSubscriptionSchema } from "@/lib/validation";

/** Registers this device for push notifications and sends a confirmation to it. */
export const POST = route(async req => {
  const user = await requireUser(req);
  if (!pushEnabled()) throw new HttpError(503, "Push notifications are not set up on this server");
  const subscription = pushSubscriptionSchema.parse(await req.json());
  await connectDb();
  await User.updateOne({ _id: user.id }, { $pull: { pushSubscriptions: { endpoint: subscription.endpoint } } });
  // Keep the ten most recent devices.
  await User.updateOne({ _id: user.id }, { $push: { pushSubscriptions: { $each: [subscription], $slice: -10 } } });
  await sendPush([user.id], { title: "Notifications are on", body: "You will hear about feedback, deadlines and sessions on this device.", url: "/notifications" });
  return NextResponse.json({ ok: true }, { status: 201 });
});

export const DELETE = route(async req => {
  const user = await requireUser(req);
  const { endpoint } = await req.json().catch(() => ({}));
  await connectDb();
  await User.updateOne({ _id: user.id }, endpoint ? { $pull: { pushSubscriptions: { endpoint: String(endpoint) } } } : { $set: { pushSubscriptions: [] } });
  return NextResponse.json({ ok: true });
});
