import crypto from "crypto";
import { shortCodeFrom } from "./short-code";
import type { z } from "zod";
import { connectDb } from "./db";
import { Cohort, CohortRequest, Institution, User } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, forbidden, notFound } from "./http";
import { audit } from "./audit";
import { notify } from "./notify";
import { requireCourse } from "./courses";
import { hashPassword, staffCohortIds } from "./services";
import type { cohortSchema, registerSchema } from "./validation";

// No 0/O, 1/I/L: the code is read aloud and copied off a projector.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const newJoinCode = () => Array.from(crypto.randomBytes(8), b => ALPHABET[b % ALPHABET.length]).join("");
export const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Shown as two groups of four so it is easy to read out. */
export const showCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

const duplicate = (error: unknown) => (error as { code?: number }).code === 11000;

export async function createCohort(user: SessionUser, input: z.infer<typeof cohortSchema>) {
  await connectDb();
  const course = await requireCourse(user.institutionId, input.courseId);
  // An instructor always teaches the cohort they create; only an admin picks other instructors.
  const instructorIds = user.role === "ADMIN" ? [...new Set(input.instructorIds ?? [])] : [user.id];
  if (user.role === "ADMIN" && instructorIds.length) {
    const valid = await User.countDocuments({ _id: { $in: instructorIds }, institutionId: user.institutionId, role: "INSTRUCTOR" });
    if (valid !== instructorIds.length) throw new HttpError(400, "Every instructor must belong to your institution");
  }
  // Without a short code (bulk or API use), one is made from the name; a clash just draws another.
  for (let attempt = 0; ; attempt++) {
    const code = input.code || shortCodeFrom(input.name);
    try {
      const cohort = await Cohort.create({ name: input.name, code, startDate: input.startDate, endDate: input.endDate, courseId: course._id, institutionId: user.institutionId, instructorIds, joinCode: newJoinCode() });
      await audit(user, { action: "cohort.create", targetType: "Cohort", targetId: cohort._id, summary: `Created cohort "${input.name}"` });
      return cohort;
    } catch (error) {
      if (!duplicate(error)) throw error;
      if (input.code || attempt >= 4) throw new HttpError(409, "Another cohort already uses that short code");
    }
  }
}

async function cohortForStaff(user: SessionUser, cohortId: string) {
  await connectDb();
  const cohort = await Cohort.findOne({ _id: cohortId, institutionId: user.institutionId });
  if (!cohort) throw notFound("Cohort");
  const mine = await staffCohortIds(user);
  if (mine && !mine.includes(String(cohort._id))) throw forbidden();
  return cohort;
}

/** Replaces the join code (the old one stops working at once), or opens and closes joining. */
export async function setJoinCode(user: SessionUser, cohortId: string, action: "ROTATE" | "OPEN" | "CLOSE") {
  const cohort = await cohortForStaff(user, cohortId);
  if (action === "ROTATE" || !cohort.joinCode) cohort.joinCode = newJoinCode();
  if (action !== "ROTATE") cohort.joinOpen = action === "OPEN";
  await cohort.save();
  const did = { ROTATE: "Replaced the join code of", OPEN: "Opened joining for", CLOSE: "Closed joining for" }[action];
  await audit(user, { action: "cohort.join-code", targetType: "Cohort", targetId: cohort._id, summary: `${did} "${cohort.name}"` });
  return { joinCode: cohort.joinCode, joinOpen: cohort.joinOpen };
}

/** Open registration: creates a student who belongs to no cohort yet and so can do nothing but ask to join one. */
export async function register(input: z.infer<typeof registerSchema>) {
  await connectDb();
  // Cohortly runs for one college, so a new account belongs to the institution that was set up first.
  const institution = await Institution.findOne().sort({ createdAt: 1 }).select("_id").lean();
  if (!institution) throw new HttpError(503, "Cohortly is not set up yet. Ask your institution's administrator.");
  try {
    return await User.create({ name: input.name, email: input.email, passwordHash: await hashPassword(input.password), role: "STUDENT", status: "ACTIVE", institutionId: institution._id, passwordChangedAt: new Date(Date.now() - 1000) });
  } catch (error) {
    if (duplicate(error)) throw new HttpError(409, "An account with this email already exists. Sign in instead.");
    throw error;
  }
}

/** A signed-in student without a cohort enters a join code. Staff then approve or decline. */
export async function askToJoin(user: SessionUser, code: string) {
  if (user.role !== "STUDENT") throw forbidden();
  if (user.cohortId) throw new HttpError(409, "You are already in a cohort");
  await connectDb();
  const cohort = await Cohort.findOne({ institutionId: user.institutionId, joinCode: normalizeCode(code), joinOpen: { $ne: false }, status: { $ne: "COMPLETED" } }).lean();
  if (!cohort) throw new HttpError(400, "That join code is not valid. Check it with your instructor.");
  // Entering another code replaces the earlier request: a student waits for one cohort at a time.
  const before = await CohortRequest.findOneAndUpdate({ userId: user.id }, { institutionId: cohort.institutionId, cohortId: cohort._id }, { upsert: true, returnDocument: "before" });
  if (!before || String(before.cohortId) !== String(cohort._id)) {
    const staff = await User.find({ institutionId: cohort.institutionId, status: "ACTIVE", $or: [{ _id: { $in: cohort.instructorIds ?? [] } }, { role: "INSTRUCTOR", cohortId: cohort._id }, { role: "ADMIN" }] }).distinct("_id");
    await notify(staff, { title: `${user.name} asked to join ${cohort.name}`, message: "Approve or decline the request on the cohort's page.", type: "JOIN", link: `/cohorts/${cohort._id}#requests` });
  }
  return { cohort: cohort.name as string };
}

/** The cohort a student is waiting to be let into, if any. */
export async function pendingJoin(userId: string): Promise<{ cohort: string; asked: Date } | null> {
  await connectDb();
  const request = await CohortRequest.findOne({ userId }).populate("cohortId", "name").lean();
  return request ? { cohort: request.cohortId?.name ?? "your cohort", asked: request.createdAt } : null;
}

export async function cancelJoin(user: SessionUser) {
  await connectDb();
  await CohortRequest.deleteOne({ userId: user.id });
  return { cancelled: true };
}

export async function listJoinRequests(user: SessionUser) {
  await connectDb();
  const query: Record<string, unknown> = { institutionId: user.institutionId };
  const mine = await staffCohortIds(user);
  if (mine) query.cohortId = { $in: mine };
  return CohortRequest.find(query).populate("cohortId", "name").populate("userId", "name email").sort({ createdAt: 1 }).lean();
}

/** Approving puts the student in the cohort; declining removes the request so they can try another code. */
export async function decideJoinRequests(user: SessionUser, ids: string[], action: "APPROVE" | "DECLINE") {
  await connectDb();
  const query: Record<string, unknown> = { _id: { $in: ids }, institutionId: user.institutionId };
  const mine = await staffCohortIds(user);
  if (mine) query.cohortId = { $in: mine };
  const requests = await CohortRequest.find(query).populate("cohortId", "name");
  if (!requests.length) throw notFound("Join request");
  let done = 0;
  for (const request of requests) {
    const cohortName = request.cohortId?.name ?? "the cohort";
    if (action === "APPROVE") {
      // Only a student who is still without a cohort is moved, so a stale request can never pull someone out of theirs.
      const student = await User.findOneAndUpdate({ _id: request.userId, institutionId: user.institutionId, role: "STUDENT", cohortId: null }, { cohortId: request.cohortId._id, enrollmentDate: new Date() }, { returnDocument: "after" });
      await request.deleteOne();
      if (!student) continue;
      await notify([student._id], { title: `You are in: ${cohortName}`, message: `Your request to join ${cohortName} was approved. Sign in to start learning with your cohort.`, type: "JOIN", link: "/dashboard" });
    } else {
      await request.deleteOne();
    }
    done++;
  }
  if (done) await audit(user, { action: action === "APPROVE" ? "join.approve" : "join.decline", targetType: "User", summary: `${action === "APPROVE" ? "Approved" : "Declined"} ${done} join ${done === 1 ? "request" : "requests"}` });
  return { action, done, skipped: requests.length - done };
}
