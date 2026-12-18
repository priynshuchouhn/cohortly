import { connectDb } from "./db";
import { Notification, User } from "./models";

type Message = { title: string; message?: string; type: string; link?: string; /** One of many sent in a loop, such as a reminder to each student. */ bulk?: boolean };

/** Notices to more people than this at once count as cohort-wide. */
export const EMAIL_GROUP_LIMIT = 5;

/**
 * Who gets a notice by email as well. Personal notices go to everyone who has not turned email off.
 * Cohort-wide ones (announcements, reminders) go only to people who said yes to email reminders:
 * a free email plan allows about 100 emails a day, and one announcement to a full cohort could use
 * all of it, leaving none for password resets and invites. EMAIL_BROADCASTS=on sends them to
 * everyone who has not said no. Either way the notice reaches the inbox, push and ntfy.
 */
export function emailAudience(recipients: number, message: { bulk?: boolean }): Record<string, unknown> {
  const wide = recipients > EMAIL_GROUP_LIMIT || Boolean(message.bulk);
  if (!wide) return { emailNotifications: { $ne: false } };
  return process.env.EMAIL_BROADCASTS === "on" ? { emailNotifications: { $ne: false }, emailReminders: { $ne: false } } : { emailNotifications: { $ne: false }, emailReminders: true };
}

/** Writes an inbox entry for each user. Notification failures never block the action that caused them. */
export async function notify(userIds: unknown[], message: Message) {
  const ids = [...new Set(userIds.filter(Boolean).map(String))];
  if (!ids.length) return;
  try {
    await connectDb();
    const { bulk: _bulk, ...entry } = message;
    void _bulk;
    await Notification.insertMany(ids.map(userId => ({ userId, ...entry })));
    const { sendPush } = await import("./push");
    await sendPush(ids, { title: message.title, body: message.message, url: message.link });
    // And to the ntfy app, for people who have set up a channel in Settings.
    const { sendNtfy } = await import("./ntfy");
    const { appUrl: base } = await import("./mail");
    const subscribers = await User.find({ _id: { $in: ids }, status: "ACTIVE", ntfyTopic: { $exists: true, $ne: null } }).select("+ntfyTopic").lean();
    await Promise.all(subscribers.map((p: { ntfyTopic: string }) => sendNtfy(p.ntfyTopic, { title: message.title, message: message.message, click: message.link ? `${base()}${message.link}` : undefined })));
    // The same message by email, for people who have not turned email off in Settings.
    const { sendEmail, appUrl, mailConfigured } = await import("./mail");
    if (mailConfigured() || process.env.NODE_ENV === "test") {
      const people = await User.find({ _id: { $in: ids }, status: "ACTIVE", ...emailAudience(ids.length, message) }).select("email").lean();
      await Promise.all(people.map((p: { email: string }) => sendEmail({ to: p.email, subject: message.title, letter: { heading: message.title, paragraphs: message.message ? [message.message] : [], action: message.link ? { label: "Open in Cohortly", url: `${appUrl()}${message.link}` } : undefined, notes: [`You can turn these emails off in Settings: ${appUrl()}/settings`] } })));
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
