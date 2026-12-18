import webpush from "web-push";
import { User } from "./models";

let configured: boolean | undefined;

/** Push is on only when a VAPID key pair is configured. */
export function pushEnabled() {
  if (configured !== undefined) return configured;
  const { NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  configured = Boolean(NEXT_PUBLIC_VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
  if (configured) webpush.setVapidDetails(VAPID_SUBJECT || "mailto:admin@example.com", NEXT_PUBLIC_VAPID_PUBLIC_KEY!, VAPID_PRIVATE_KEY!);
  return configured;
}

/** Sends a push to every device the users have registered. Dead subscriptions are removed. */
export async function sendPush(userIds: string[], payload: { title: string; body?: string; url?: string }) {
  if (!pushEnabled() || !userIds.length) return;
  const users = await User.find({ _id: { $in: userIds }, "pushSubscriptions.0": { $exists: true } }).select("+pushSubscriptions").lean();
  const body = JSON.stringify({ title: payload.title, body: payload.body?.slice(0, 180), url: payload.url ?? "/notifications" });
  await Promise.all(
    users.flatMap((user: { _id: unknown; pushSubscriptions: { endpoint: string; keys: { p256dh: string; auth: string } }[] }) =>
      user.pushSubscriptions.map(async sub => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body, { TTL: 3600 });
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await User.updateOne({ _id: user._id }, { $pull: { pushSubscriptions: { endpoint: sub.endpoint } } });
        }
      })
    )
  );
}
