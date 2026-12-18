import { connectDb } from "./db";
import { Notification, User } from "./models";

type Message = { title: string; message?: string; type: string; link?: string };

/** Writes an inbox entry for each user. Notification failures never block the action that caused them. */
export async function notify(userIds: unknown[], message: Message) {
  const ids = [...new Set(userIds.filter(Boolean).map(String))];
  if (!ids.length) return;
  try {
    await connectDb();
    await Notification.insertMany(ids.map(userId => ({ userId, ...message })));
    const { sendPush } = await import("./push");
    await sendPush(ids, { title: message.title, body: message.message, url: message.link });
    // The same message by email, for people who have not turned email off in Settings.
    const { sendEmail, appUrl, mailConfigured } = await import("./mail");
    if (mailConfigured() || process.env.NODE_ENV === "test") {
      const people = await User.find({ _id: { $in: ids }, status: "ACTIVE", emailNotifications: { $ne: false } }).select("email").lean();
      await Promise.all(people.map((p: { email: string }) => sendEmail({ to: p.email, subject: message.title, text: `${message.message ?? message.title}${message.link ? `\n\nOpen it: ${appUrl()}${message.link}` : ""}\n\nYou can turn these emails off in Settings.` })));
    }
  } catch (error) {
    console.error("Could not write notifications", error);
  }
}

export async function notifyCohortStudents(institutionId: string, cohortId: unknown, message: Message) {
  await connectDb();
  const ids = await User.find({ institutionId, cohortId, role: "STUDENT", status: "ACTIVE" }).distinct("_id");
  await notify(ids, message);
}
