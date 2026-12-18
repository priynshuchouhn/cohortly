import { connectDb } from "./db";
import { HttpError, forbidden, notFound } from "./http";
import { Cohort, OfficeSlot, User } from "./models";
import { notify } from "./notify";
import { audit } from "./audit";
import { switchesFor } from "./cohort-switches";
import type { SessionUser } from "./auth";
import type { z } from "zod";
import type { officeSlotsSchema } from "./validation";

export type Slot = { id: string; startsAt: string; minutes: number; location?: string; instructor: string; instructorId: string; student?: string; studentId?: string; topic?: string; mine: boolean; join?: string };

const isLink = (v?: string | null) => Boolean(v && /^https:\/\//i.test(v));

const when = (d: Date) => d.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Staff open one or several back-to-back slots. */
export async function openSlots(user: SessionUser, input: z.infer<typeof officeSlotsSchema>) {
  if (input.startsAt.getTime() < Date.now()) throw new HttpError(400, "Choose a time in the future");
  await connectDb();
  const starts = Array.from({ length: input.count }, (_, i) => new Date(input.startsAt.getTime() + i * input.minutes * 60_000));
  const end = new Date(starts[starts.length - 1].getTime() + input.minutes * 60_000);
  // Refuse the whole batch if any of it overlaps what this person already offers.
  const near: { startsAt: Date; minutes: number }[] = await OfficeSlot.find({ instructorId: user.id, startsAt: { $gte: new Date(input.startsAt.getTime() - 120 * 60_000), $lt: end } }).select("startsAt minutes").lean();
  if (near.some(s => s.startsAt.getTime() + s.minutes * 60_000 > input.startsAt.getTime())) throw new HttpError(409, "You already have office hours in that time");
  await OfficeSlot.insertMany(starts.map(startsAt => ({ institutionId: user.institutionId, instructorId: user.id, startsAt, minutes: input.minutes, location: input.location })));
  await audit(user, { action: "office.open", targetType: "OfficeSlot", summary: `Opened ${input.count} office-hour ${input.count === 1 ? "slot" : "slots"}` });
  return { created: input.count };
}

/** The staff a student can book with: the instructors of their cohort. */
async function teachersOf(user: SessionUser): Promise<string[]> {
  if (!user.cohortId) return [];
  const cohort = await Cohort.findOne({ _id: user.cohortId, institutionId: user.institutionId }).select("instructorIds officeHoursOff").lean() as { instructorIds?: unknown[]; officeHoursOff?: boolean } | null;
  // Switched off for this cohort: nobody to book with. A booking made earlier stays visible.
  if (cohort?.officeHoursOff) return [];
  return (cohort?.instructorIds ?? []).map(String);
}

type Row = { _id: unknown; startsAt: Date; minutes: number; location?: string; topic?: string; instructorId: { _id: unknown; name: string; meetLink?: string } | null; studentId?: { _id: unknown; name: string } | null };

/** Upcoming slots: a student sees free ones from their instructors plus their own bookings; staff see their own (admins: all). */
export async function listSlots(user: SessionUser): Promise<Slot[]> {
  await connectDb();
  const soon = { institutionId: user.institutionId, startsAt: { $gt: new Date(Date.now() - 30 * 60_000) } };
  const query = user.role === "STUDENT"
    ? { ...soon, $or: [{ studentId: user.id }, { instructorId: { $in: await teachersOf(user) }, studentId: null, startsAt: { $gt: new Date() } }] }
    : user.role === "INSTRUCTOR" ? { ...soon, instructorId: user.id } : soon;
  const rows = await OfficeSlot.find(query).populate("instructorId", "name meetLink").populate("studentId", "name").sort({ startsAt: 1 }).limit(200).lean() as Row[];
  // Where to meet: a link typed on the slot wins, otherwise the instructor's own meeting room.
  // A student gets it only for a slot they have booked.
  const join = (r: Row) => {
    const url = isLink(r.location) ? r.location : isLink(r.instructorId?.meetLink) ? r.instructorId!.meetLink : undefined;
    return user.role !== "STUDENT" || String(r.studentId?._id) === user.id ? url : undefined;
  };
  return rows.filter(r => r.instructorId).map(r => ({
    join: join(r),
    id: String(r._id), startsAt: r.startsAt.toISOString(), minutes: r.minutes, location: r.location || undefined,
    instructor: r.instructorId!.name, instructorId: String(r.instructorId!._id),
    student: r.studentId?.name, studentId: r.studentId ? String(r.studentId._id) : undefined, topic: r.topic || undefined,
    mine: user.role === "STUDENT" ? String(r.studentId?._id) === user.id : String(r.instructorId!._id) === user.id,
  }));
}

/** A student takes a free slot. Two students pressing at once cannot both get it. */
export async function bookSlot(user: SessionUser, id: string, topic?: string) {
  await connectDb();
  const slot = await OfficeSlot.findOne({ _id: id, institutionId: user.institutionId });
  if (!slot) throw notFound("Slot");
  if (!(await switchesFor(user)).office) throw new HttpError(403, "Office hours are turned off for your cohort");
  if (!(await teachersOf(user)).includes(String(slot.instructorId))) throw forbidden();
  if (slot.startsAt.getTime() <= Date.now()) throw new HttpError(400, "That slot has already started");
  // One upcoming booking per instructor, so one student cannot take the whole afternoon.
  if (await OfficeSlot.exists({ instructorId: slot.instructorId, studentId: user.id, startsAt: { $gt: new Date() } })) throw new HttpError(409, "You already have a slot booked with this instructor. Cancel it to pick another.");
  const taken = await OfficeSlot.findOneAndUpdate({ _id: id, studentId: null }, { studentId: user.id, topic, bookedAt: new Date() }, { new: true });
  if (!taken) throw new HttpError(409, "Someone just took that slot. Pick another.");
  await notify([slot.instructorId], { type: "OFFICE", title: `${user.name} booked office hours`, message: `${when(slot.startsAt)}${topic ? ` · ${topic}` : ""}`, link: "/office-hours" });
  return { booked: true };
}

/** A student gives their slot back; staff remove a slot of their own (an admin, anyone's), telling the student if it was booked. */
export async function cancelSlot(user: SessionUser, id: string) {
  await connectDb();
  const slot = await OfficeSlot.findOne({ _id: id, institutionId: user.institutionId });
  if (!slot) throw notFound("Slot");
  if (user.role === "STUDENT") {
    if (String(slot.studentId) !== user.id) throw forbidden();
    await OfficeSlot.updateOne({ _id: id }, { $unset: { studentId: 1, topic: 1, bookedAt: 1 } });
    await notify([slot.instructorId], { type: "OFFICE", title: `${user.name} cancelled office hours`, message: when(slot.startsAt), link: "/office-hours" });
    return { cancelled: true };
  }
  if (user.role === "INSTRUCTOR" && String(slot.instructorId) !== user.id) throw forbidden();
  await OfficeSlot.deleteOne({ _id: id });
  if (slot.studentId && slot.startsAt.getTime() > Date.now()) {
    const owner = await User.findById(slot.instructorId).select("name").lean() as { name: string } | null;
    await notify([slot.studentId], { type: "OFFICE", title: "Office hours cancelled", message: `${owner?.name ?? "Your instructor"} cancelled ${when(slot.startsAt)}. Pick another slot.`, link: "/office-hours" });
  }
  return { removed: true };
}
