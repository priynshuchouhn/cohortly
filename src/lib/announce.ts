import type { z } from "zod";
import { connectDb } from "./db";
import { Announcement, User } from "./models";
import type { SessionUser } from "./auth";
import { forbidden, notFound } from "./http";
import { audit } from "./audit";
import { requireCohortAccess } from "./manage";
import { notify, notifyCohortStudents } from "./notify";
import { staffCohortIds } from "./services";
import type { announcementSchema } from "./validation";

/** Posts a notice to one cohort, or (admins only) to everyone in the institution. */
export async function postAnnouncement(user: SessionUser, input: z.infer<typeof announcementSchema>) {
  await connectDb();
  if (input.cohortId) await requireCohortAccess(user, input.cohortId);
  else if (user.role !== "ADMIN") throw forbidden();
  const item = await Announcement.create({ institutionId: user.institutionId, cohortId: input.cohortId || undefined, authorId: user.id, title: input.title, body: input.body, pinned: input.pinned ?? false });
  const message = { type: "ANNOUNCEMENT", title: input.title, message: input.body.slice(0, 300), link: "/dashboard" };
  if (input.cohortId) await notifyCohortStudents(user.institutionId, input.cohortId, message);
  else await notify(await User.find({ institutionId: user.institutionId, status: "ACTIVE", _id: { $ne: user.id } }).distinct("_id"), message);
  await audit(user, { action: "announcement.post", targetType: "Announcement", targetId: item._id, summary: `Posted announcement "${input.title}"` });
  return item;
}

export async function removeAnnouncement(user: SessionUser, id: string) {
  await connectDb();
  const item = await Announcement.findOne({ _id: id, institutionId: user.institutionId });
  if (!item) throw notFound("Announcement");
  if (user.role !== "ADMIN" && String(item.authorId) !== user.id) throw forbidden();
  await item.deleteOne();
  await audit(user, { action: "announcement.remove", targetType: "Announcement", targetId: item._id, summary: `Removed announcement "${item.title}"` });
}

export type AnnouncementRow = { _id: unknown; title: string; body: string; pinned?: boolean; createdAt: Date; authorId?: { _id: unknown; name?: string }; cohortId?: { _id: unknown; name?: string } };

/** What a person should see: notices for everyone plus those for their cohort (students) or the cohorts they teach. Pinned first. */
export async function announcementsFor(user: SessionUser, limit = 5): Promise<AnnouncementRow[]> {
  await connectDb();
  const cohorts = user.role === "STUDENT" ? (user.cohortId ? [user.cohortId] : []) : await staffCohortIds(user);
  const query: Record<string, unknown> = { institutionId: user.institutionId };
  if (cohorts) query.$or = [{ cohortId: { $exists: false } }, { cohortId: null }, { cohortId: { $in: cohorts } }];
  return Announcement.find(query).populate("authorId", "name").populate("cohortId", "name").sort({ pinned: -1, createdAt: -1 }).limit(limit).lean();
}
