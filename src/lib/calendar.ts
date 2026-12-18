import crypto from "crypto";
import { connectDb } from "./db";
import { Assignment, Session, User } from "./models";
import type { SessionUser } from "./auth";
import type { Role } from "./models";
import { effectiveDeadline, sessionScope, staffCohortIds } from "./services";

const stamp = (d: Date | string) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, "");
/** Escapes text and folds long lines, as RFC 5545 requires. */
const text = (value: string) => value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
const fold = (line: string) => line.match(/.{1,73}/gu)?.join("\r\n ") ?? line;

export type CalendarEvent = { uid: string; title: string; start: Date | string; end: Date | string; location?: string; description?: string; cancelled?: boolean; url?: string };

export function toICalendar(name: string, events: CalendarEvent[], now = new Date()) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Cohortly//Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${text(name)}`];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}@cohortly`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`, `SUMMARY:${text(e.title)}`);
    if (e.location) lines.push(`LOCATION:${text(e.location)}`);
    if (e.description) lines.push(`DESCRIPTION:${text(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    if (e.cancelled) lines.push("STATUS:CANCELLED");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Creates or replaces the secret in a user's calendar link. Replacing it disconnects every calendar using the old one. */
export async function issueCalendarToken(userId: string) {
  await connectDb();
  const token = crypto.randomBytes(32).toString("base64url");
  await User.updateOne({ _id: userId }, { calendarToken: token });
  return token;
}

export async function calendarFeed(token: string, origin: string) {
  if (!/^[\w-]{40,50}$/.test(token)) return null;
  await connectDb();
  const user = await User.findOne({ calendarToken: token, status: "ACTIVE" }).lean();
  if (!user) return null;
  const me: SessionUser = { id: String(user._id), name: user.name, email: user.email, role: user.role as Role, institutionId: String(user.institutionId), cohortId: user.cohortId ? String(user.cohortId) : undefined, mustChangePassword: false };
  const cohorts = await staffCohortIds(me);
  const assignmentQuery: Record<string, unknown> = { institutionId: me.institutionId, deadline: { $ne: null } };
  if (cohorts) assignmentQuery.cohortId = { $in: cohorts };
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [sessions, assignments] = await Promise.all([
    Session.find({ ...sessionScope(me), startsAt: { $gte: since } }).populate("cohortId", "name").sort({ startsAt: 1 }).limit(500).lean(),
    Assignment.find(assignmentQuery).select("title deadline extensions cohortId").limit(500).lean(),
  ]);
  const events: CalendarEvent[] = sessions.map((s: { _id: unknown; title: string; startsAt: Date; endsAt: Date; location?: string; preparation?: string; status: string; cohortId?: { name?: string } }) => ({
    uid: `session-${s._id}`, title: s.title, start: s.startsAt, end: s.endsAt, location: s.location, cancelled: s.status === "CANCELLED",
    description: [s.cohortId?.name, s.preparation && `Preparation: ${s.preparation}`].filter(Boolean).join("\n"), url: `${origin}/sessions/${s._id}`,
  }));
  for (const a of assignments) {
    const deadline = me.role === "STUDENT" ? effectiveDeadline(a, me.id) : a.deadline && new Date(a.deadline);
    if (!deadline || deadline < since) continue;
    events.push({ uid: `deadline-${a._id}`, title: `Due: ${a.title}`, start: new Date(deadline.getTime() - 30 * 60_000), end: deadline, url: `${origin}/assignments/${a._id}` });
  }
  return toICalendar("Cohortly", events);
}
