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
  } catch (error) {
    console.error("Could not write notifications", error);
  }
}

export async function notifyCohortStudents(institutionId: string, cohortId: unknown, message: Message) {
  await connectDb();
  const ids = await User.find({ institutionId, cohortId, role: "STUDENT", status: "ACTIVE" }).distinct("_id");
  await notify(ids, message);
}
