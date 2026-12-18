import type { z } from "zod";
import { connectDb } from "./db";
import { Assignment, Attendance, Cohort, Institution, Module, Session, Upload, User } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, forbidden, notFound } from "./http";
import { notify, notifyCohortStudents } from "./notify";
import { hashPassword, requireCohort, staffCohortIds, temporaryPassword } from "./services";
import type {
  assignmentPatchSchema, assignmentSchema, cohortPatchSchema, manualAttendanceSchema, modulePatchSchema, moduleSchema,
  personPatchSchema, resourceSchema, sessionPatchSchema,
} from "./validation";

const AFTER = { returnDocument: "after" as const, runValidators: true };

/** Confirms the cohort is in the institution and, for instructors, that they teach it. */
export async function requireCohortAccess(user: SessionUser, cohortId: unknown) {
  const cohort = await requireCohort(user.institutionId, String(cohortId));
  const allowed = await staffCohortIds(user);
  if (allowed && !allowed.includes(String(cohortId))) throw forbidden();
  return cohort;
}

/* ---------------------------------------------------------------- modules */

export async function createModule(user: SessionUser, input: z.infer<typeof moduleSchema>) {
  await connectDb();
  return Module.create({ ...input, institutionId: user.institutionId });
}

export async function updateModule(user: SessionUser, id: string, input: z.infer<typeof modulePatchSchema>) {
  await connectDb();
  const item = await Module.findOneAndUpdate({ _id: id, institutionId: user.institutionId }, input, AFTER);
  if (!item) throw notFound("Module");
  return item;
}

/* ------------------------------------------------------------ assignments */

type ProblemInput = z.infer<typeof assignmentSchema>["problems"][number];

async function withPoints(institutionId: string, problems: ProblemInput[]) {
  const institution = await Institution.findById(institutionId).select("settings.points").lean();
  const defaults = { EASY: institution?.settings?.points?.easy ?? 10, MEDIUM: institution?.settings?.points?.medium ?? 20, HARD: institution?.settings?.points?.hard ?? 30 };
  return problems.map(p => ({ title: p.title, url: p.url || undefined, difficulty: p.difficulty, points: p.points ?? defaults[p.difficulty] }));
}

export async function createAssignment(user: SessionUser, input: z.infer<typeof assignmentSchema>) {
  await requireCohortAccess(user, input.cohortId);
  if (!(await Module.exists({ _id: input.moduleId, institutionId: user.institutionId }))) throw new HttpError(400, "That module does not exist in your institution");
  const item = await Assignment.create({ ...input, institutionId: user.institutionId, problems: await withPoints(user.institutionId, input.problems) });
  await notifyCohortStudents(user.institutionId, input.cohortId, { type: "ASSIGNMENT", title: `New assignment: ${input.title}`, message: `${input.problems.length} problems to solve.`, link: "/assignments" });
  return item;
}

export async function updateAssignment(user: SessionUser, id: string, input: z.infer<typeof assignmentPatchSchema>) {
  await connectDb();
  const item = await Assignment.findOne({ _id: id, institutionId: user.institutionId });
  if (!item) throw notFound("Assignment");
  await requireCohortAccess(user, item.cohortId);
  if (input.title !== undefined) item.title = input.title;
  if (input.instructions !== undefined) item.instructions = input.instructions;
  if (input.audioRequired !== undefined) item.audioRequired = input.audioRequired;
  if (input.peerReview !== undefined) item.peerReview = input.peerReview;
  if (input.deadline !== undefined) item.deadline = input.deadline ?? undefined;
  // Problems can be added but not removed, because submissions refer to them.
  if (input.addProblems?.length) item.problems.push(...(await withPoints(user.institutionId, input.addProblems)));
  await item.save();
  return item;
}

/* ----------------------------------------------------------------- people */

export async function updatePerson(admin: SessionUser, id: string, input: z.infer<typeof personPatchSchema>) {
  await connectDb();
  const person = await User.findOne({ _id: id, institutionId: admin.institutionId });
  if (!person) throw notFound("Person");
  if (id === admin.id && input.status === "INACTIVE") throw new HttpError(400, "You cannot deactivate your own account");
  if (input.name !== undefined) person.name = input.name;
  if (input.status !== undefined) person.status = input.status;
  if (input.leetcodeUsername !== undefined) person.leetcodeUsername = input.leetcodeUsername ?? undefined;
  if (input.cohortId !== undefined) {
    if (input.cohortId) await requireCohort(admin.institutionId, input.cohortId);
    person.cohortId = input.cohortId ?? undefined;
  }
  let password: string | undefined;
  if (input.resetPassword) {
    password = temporaryPassword();
    person.passwordHash = await hashPassword(password);
    person.mustChangePassword = true;
    // Signs the person out everywhere.
    person.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  }
  await person.save();
  return { id: String(person._id), temporaryPassword: password };
}

/* ---------------------------------------------------------------- cohorts */

export async function updateCohort(admin: SessionUser, id: string, input: z.infer<typeof cohortPatchSchema>) {
  await connectDb();
  const cohort = await Cohort.findOne({ _id: id, institutionId: admin.institutionId });
  if (!cohort) throw notFound("Cohort");
  if (input.instructorIds) {
    const valid = await User.countDocuments({ _id: { $in: input.instructorIds }, institutionId: admin.institutionId, role: "INSTRUCTOR" });
    if (valid !== new Set(input.instructorIds).size) throw new HttpError(400, "Every instructor must belong to your institution");
    cohort.instructorIds = input.instructorIds;
  }
  for (const key of ["name", "code", "startDate", "endDate", "status"] as const) if (input[key] !== undefined) cohort.set(key, input[key]);
  if (cohort.startDate && cohort.endDate && cohort.endDate <= cohort.startDate) throw new HttpError(400, "End date must follow start date");
  await cohort.save();
  return cohort;
}

/* --------------------------------------------------------------- sessions */

/** A session a staff member may manage: any in the institution for admins, their own for instructors. */
export async function requireManagedSession(user: SessionUser, id: string) {
  await connectDb();
  const query: Record<string, unknown> = { _id: id, institutionId: user.institutionId };
  if (user.role === "INSTRUCTOR") query.instructorId = user.id;
  const session = await Session.findOne(query);
  if (!session) throw notFound("Session");
  return session;
}

/** Closes a session and records everyone who never checked in as absent. */
export async function completeSession(session: { _id: unknown; institutionId: unknown; cohortId: unknown; status: string; save: () => Promise<unknown> }) {
  const students = await User.find({ institutionId: session.institutionId, cohortId: session.cohortId, role: "STUDENT", status: "ACTIVE" }).distinct("_id");
  const recorded = new Set((await Attendance.find({ sessionId: session._id }).distinct("studentId")).map(String));
  const missing = students.filter((id: unknown) => !recorded.has(String(id)));
  if (missing.length) {
    await Attendance.insertMany(missing.map((studentId: unknown) => ({ sessionId: session._id, studentId, status: "ABSENT", source: "SYSTEM" })), { ordered: false }).catch(() => undefined);
  }
  session.status = "COMPLETED";
  await session.save();
  return missing.length;
}

export async function updateSession(user: SessionUser, id: string, input: z.infer<typeof sessionPatchSchema>) {
  const session = await requireManagedSession(user, id);
  const before = { startsAt: session.startsAt.getTime(), status: session.status };
  for (const key of ["title", "startsAt", "endsAt"] as const) if (input[key] !== undefined) session.set(key, input[key]);
  for (const key of ["description", "location", "preparation"] as const) if (input[key] !== undefined) session.set(key, input[key] ?? undefined);
  if (input.moduleId !== undefined) {
    if (input.moduleId && !(await Module.exists({ _id: input.moduleId, institutionId: user.institutionId }))) throw new HttpError(400, "That module does not exist in your institution");
    session.moduleId = input.moduleId ?? undefined;
  }
  if (session.endsAt <= session.startsAt) throw new HttpError(400, "End time must follow start time");

  if (input.status === "COMPLETED" && before.status !== "COMPLETED") {
    await completeSession(session);
  } else {
    if (input.status) session.status = input.status;
    await session.save();
  }

  const link = `/sessions/${session._id}`;
  if (session.status === "CANCELLED" && before.status !== "CANCELLED") {
    await notifyCohortStudents(user.institutionId, session.cohortId, { type: "SESSION", title: `Cancelled: ${session.title}`, link });
  } else if (session.status === "SCHEDULED" && session.startsAt.getTime() !== before.startsAt) {
    await notifyCohortStudents(user.institutionId, session.cohortId, { type: "SESSION", title: `Rescheduled: ${session.title}`, message: `Now starts ${session.startsAt.toUTCString()}.`, link });
  }
  return session;
}

export async function addResource(user: SessionUser, sessionId: string, input: z.infer<typeof resourceSchema>) {
  const session = await requireManagedSession(user, sessionId);
  let url = input.url;
  if (input.uploadId) {
    const upload = await Upload.findOne({ _id: input.uploadId, institutionId: user.institutionId, kind: "RESOURCE" });
    if (!upload) throw new HttpError(400, "That file was not uploaded or has expired");
    // Ties the file to the cohort so only its students can download it.
    upload.cohortId = session.cohortId;
    await upload.save();
    url = `/api/files/${upload._id}`;
  }
  const published = input.published ?? true;
  session.resources.push({ title: input.title, url, kind: input.uploadId ? "FILE" : "LINK", published });
  await session.save();
  if (published) await notifyCohortStudents(user.institutionId, session.cohortId, { type: "RESOURCE", title: `New resource: ${input.title}`, message: session.title, link: `/sessions/${session._id}` });
  return session;
}

export async function removeResource(user: SessionUser, sessionId: string, resourceId: string) {
  const session = await requireManagedSession(user, sessionId);
  const resource = session.resources.id(resourceId);
  if (!resource) throw notFound("Resource");
  resource.deleteOne();
  await session.save();
  return session;
}

/* ------------------------------------------------------------- attendance */

export async function manualAttendance(user: SessionUser, input: z.infer<typeof manualAttendanceSchema>) {
  const session = await requireManagedSession(user, input.sessionId);
  if (session.status === "CANCELLED") throw new HttpError(409, "This session was cancelled");
  const student = await User.exists({ _id: input.studentId, institutionId: user.institutionId, cohortId: session.cohortId, role: "STUDENT" });
  if (!student) throw new HttpError(400, "That student is not in this session's cohort");
  const record = await Attendance.findOneAndUpdate(
    { sessionId: session._id, studentId: input.studentId },
    { status: input.status, source: "MANUAL", overrideReason: input.reason || `Set by ${user.name}`, markedAt: new Date() },
    { upsert: true, returnDocument: "after", runValidators: true }
  );
  await notify([input.studentId], { type: "ATTENDANCE", title: `Attendance updated: ${input.status.toLowerCase()}`, message: session.title, link: `/sessions/${session._id}` });
  return record;
}
