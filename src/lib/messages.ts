import { Types } from "mongoose";
import { connectDb } from "./db";
import { HttpError, forbidden } from "./http";
import { Cohort, DirectMessage, Notification, Typing, User } from "./models";
import { notify } from "./notify";
import { staffCohortIds } from "./services";
import { messagesOffCohorts } from "./cohort-switches";
import type { SessionUser } from "./auth";

export type Contact = { id: string; name: string; role: string; note?: string };
export type Thread = Contact & { last: string; lastAt: string; lastMine: boolean; unread: number };
export type Note = { id: string; body: string; mine: boolean; at: string };
/** How far the other person has got: every note of mine up to these times has reached them, or been read. */
export type Marks = { deliveredTo: string | null; readTo: string | null };

const first = (name: string) => name.split(" ")[0];

/**
 * Who a person may write to. Students: the instructors of their cohort, or the admins when the
 * cohort has none yet. Staff: the students they teach (admins: every student).
 */
export async function contacts(user: SessionUser): Promise<Contact[]> {
  await connectDb();
  const base = { institutionId: user.institutionId, status: "ACTIVE" };
  if (user.role === "STUDENT") {
    if (!user.cohortId) return [];
    const cohort = await Cohort.findOne({ _id: user.cohortId, institutionId: user.institutionId }).select("instructorIds messagesOff").lean() as { instructorIds?: unknown[]; messagesOff?: boolean } | null;
    if (cohort?.messagesOff) return [];
    const teachers = await User.find({ ...base, role: "INSTRUCTOR", _id: { $in: cohort?.instructorIds ?? [] } }).select("name role").sort({ name: 1 }).lean();
    const people = teachers.length ? teachers : await User.find({ ...base, role: "ADMIN" }).select("name role").sort({ name: 1 }).lean();
    return people.map((p: { _id: unknown; name: string; role: string }) => ({ id: String(p._id), name: p.name, role: p.role, note: p.role === "ADMIN" ? "Administrator" : "Instructor" }));
  }
  const [cohorts, off] = await Promise.all([staffCohortIds(user), messagesOffCohorts(user.institutionId)]);
  // Students in a cohort with messages switched off cannot be written to either.
  const students = await User.find({ ...base, role: "STUDENT", cohortId: cohorts ? { $in: cohorts.filter(c => !off.includes(String(c))) } : { $ne: null, $nin: off } }).select("name role cohortId").populate("cohortId", "name").sort({ name: 1 }).lean();
  return students.map((p: { _id: unknown; name: string; role: string; cohortId?: { name?: string } }) => ({ id: String(p._id), name: p.name, role: p.role, note: p.cohortId?.name }));
}

/** The two sides of a conversation, or a refusal when these two may not write to each other. */
async function pair(user: SessionUser, otherId: string) {
  const other = (await contacts(user)).find(c => c.id === otherId);
  if (!other) throw forbidden();
  return { other, key: user.role === "STUDENT" ? { studentId: user.id, staffId: otherId } : { studentId: otherId, staffId: user.id } };
}

export async function sendMessage(user: SessionUser, to: string, body: string) {
  const { other, key } = await pair(user, to);
  // One alert per burst: if they already have unread notes from this person, they have been told.
  const alreadyWaiting = await DirectMessage.exists({ ...key, fromId: user.id, readAt: null });
  const note = await DirectMessage.create({ institutionId: user.institutionId, ...key, fromId: user.id, body });
  // The note is on its way, so they are no longer "typing".
  await Typing.deleteOne({ fromId: user.id, toId: to });
  if (!alreadyWaiting) await notify([other.id], { type: "MESSAGE", title: `${first(user.name)} sent you a message`, message: body.length > 160 ? `${body.slice(0, 157)}…` : body, link: `/messages/${user.id}` });
  return { id: String(note._id), at: (note.createdAt as Date).toISOString() };
}

/** How long one "I am typing" signal counts for. The writer's page repeats it while they keep typing. */
const TYPING_FOR = 6_000;

/** Records that this person is writing to the other one right now. */
export async function setTyping(user: SessionUser, otherId: string) {
  if (!Types.ObjectId.isValid(otherId)) throw new HttpError(404, "Conversation not found");
  await pair(user, otherId);
  await Typing.updateOne({ fromId: user.id, toId: otherId }, { at: new Date() }, { upsert: true });
  return { ok: true };
}

/** A conversation, oldest first. Opening it marks the other person's notes as read. */
export async function thread(user: SessionUser, otherId: string, since?: string | null): Promise<{ other: Contact; notes: Note[]; marks: Marks; typing: boolean }> {
  if (!Types.ObjectId.isValid(otherId)) throw new HttpError(404, "Conversation not found");
  const { other, key } = await pair(user, otherId);
  // An open conversation asks only for what arrived after the last note it has.
  const after = since ? new Date(since) : null;
  const notes = await DirectMessage.find({ ...key, ...(after && !Number.isNaN(after.getTime()) ? { createdAt: { $gt: after } } : {}) }).sort({ createdAt: 1 }).limit(500).lean();
  const now = new Date();
  await Promise.all([
    DirectMessage.updateMany({ ...key, fromId: otherId, readAt: null }, { readAt: now }),
    DirectMessage.updateMany({ ...key, fromId: otherId, deliveredAt: null }, { deliveredAt: now }),
    // They are reading the conversation, so its "sent you a message" notice is dealt with too.
    Notification.updateMany({ userId: user.id, type: "MESSAGE", link: `/messages/${otherId}`, readAt: null }, { readAt: now }),
  ]);
  const newest = (extra: Record<string, unknown>) => DirectMessage.findOne({ ...key, fromId: user.id, ...extra }).sort({ createdAt: -1 }).select("createdAt").lean() as Promise<{ createdAt: Date } | null>;
  const [reached, read, typing] = await Promise.all([
    newest({ $or: [{ deliveredAt: { $ne: null } }, { readAt: { $ne: null } }] }),
    newest({ readAt: { $ne: null } }),
    Typing.exists({ fromId: otherId, toId: user.id, at: { $gt: new Date(Date.now() - TYPING_FOR) } }),
  ]);
  const marks = { deliveredTo: reached?.createdAt.toISOString() ?? null, readTo: read?.createdAt.toISOString() ?? null };
  return { other, marks, typing: Boolean(typing), notes: notes.map((n: { _id: unknown; body: string; fromId: unknown; createdAt: Date }) => ({ id: String(n._id), body: n.body, mine: String(n.fromId) === user.id, at: n.createdAt.toISOString() })) };
}

const mine = (user: SessionUser) => (user.role === "STUDENT" ? { studentId: new Types.ObjectId(user.id) } : { staffId: new Types.ObjectId(user.id) });

/** Every conversation the person is part of, newest first. */
export async function threads(user: SessionUser): Promise<Thread[]> {
  await connectDb();
  const otherField = user.role === "STUDENT" ? "$staffId" : "$studentId";
  const me = new Types.ObjectId(user.id);
  const rows: { _id: unknown; last: string; lastAt: Date; lastFrom: unknown; unread: number }[] = await DirectMessage.aggregate([
    { $match: { institutionId: new Types.ObjectId(user.institutionId), ...mine(user) } },
    { $sort: { createdAt: 1 } },
    { $group: { _id: otherField, last: { $last: "$body" }, lastAt: { $last: "$createdAt" }, lastFrom: { $last: "$fromId" }, unread: { $sum: { $cond: [{ $and: [{ $ne: ["$fromId", me] }, { $eq: [{ $ifNull: ["$readAt", null] }, null] }] }, 1, 0] } } } },
    { $sort: { lastAt: -1 } },
  ]);
  const people: { _id: unknown; name: string; role: string }[] = await User.find({ _id: { $in: rows.map(r => r._id) } }).select("name role").lean();
  const byId = new Map(people.map(p => [String(p._id), p]));
  // Only conversations that can still be opened: not ones with a cohort whose messages are off.
  const allowed = new Set((await contacts(user)).map(c => c.id));
  return rows.flatMap(r => {
    const p = allowed.has(String(r._id)) ? byId.get(String(r._id)) : undefined;
    return p ? [{ id: String(r._id), name: p.name, role: p.role, last: r.last, lastAt: r.lastAt.toISOString(), lastMine: String(r.lastFrom) === user.id, unread: r.unread }] : [];
  });
}

/**
 * Records that this person's device has now received everything sent to them. Called whenever
 * one of their pages loads or checks for news, which is what "delivered" means to the sender.
 */
export async function markDelivered(user: SessionUser) {
  await connectDb();
  await DirectMessage.updateMany({ institutionId: user.institutionId, ...(user.role === "STUDENT" ? { studentId: user.id } : { staffId: user.id }), fromId: { $ne: user.id }, deliveredAt: null }, { deliveredAt: new Date() });
}

/** How many notes are waiting for this person, for the menu. */
export async function unreadMessages(user: SessionUser) {
  await connectDb();
  const off = await messagesOffCohorts(user.institutionId);
  // Notes that can no longer be opened should not leave a badge behind.
  if (user.role === "STUDENT" && user.cohortId && off.includes(user.cohortId)) return 0;
  const hidden = user.role !== "STUDENT" && off.length ? await User.find({ institutionId: user.institutionId, cohortId: { $in: off } }).distinct("_id") : [];
  return DirectMessage.countDocuments({ institutionId: user.institutionId, ...(user.role === "STUDENT" ? { studentId: user.id } : { staffId: user.id, ...(hidden.length ? { studentId: { $nin: hidden } } : {}) }), fromId: { $ne: user.id }, readAt: null });
}
