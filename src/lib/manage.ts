import type { z } from "zod";
import { connectDb } from "./db";
import { Assignment, Attendance, Cohort, Institution, Module, Session, Upload, User } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, forbidden, notFound } from "./http";
import { notify, notifyCohortStudents } from "./notify";
import { audit } from "./audit";
import { criterionKey, getSettings } from "./settings";
import { hashPassword, requireCohort, staffCohortIds, temporaryPassword } from "./services";
import { youtubeId } from "./validation";
import { sendInvite } from "./mail";
import { courseFor, requireCourse } from "./courses";
import type {
  materialSchema, assignmentPatchSchema, assignmentSchema, cohortPatchSchema, manualAttendanceSchema, modulePatchSchema, moduleSchema,
  extensionSchema, moduleOrderSchema, personPatchSchema, resourceSchema, sessionPatchSchema, sessionSchema, settingsSchema,
} from "./validation";
import { importRowSchema } from "./validation";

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
  const course = await requireCourse(user.institutionId, input.courseId);
  const item = await Module.create({ ...input, courseId: course._id, institutionId: user.institutionId });
  await audit(user, { action: "module.create", targetType: "Module", targetId: item._id, summary: `Added module "${input.name}"` });
  return item;
}

export async function updateModule(user: SessionUser, id: string, input: z.infer<typeof modulePatchSchema>) {
  await connectDb();
  if (input.courseId) await requireCourse(user.institutionId, input.courseId);
  const item = await Module.findOneAndUpdate({ _id: id, institutionId: user.institutionId }, input, AFTER);
  if (!item) throw notFound("Module");
  await audit(user, { action: "module.update", targetType: "Module", targetId: item._id, summary: `Edited module "${item.name}" (${Object.keys(input).join(", ")})` });
  return item;
}

/**
 * Puts a course's modules in a new order. The positions already in use are kept and handed out again,
 * so a path numbered 1, 2, 5 stays 1, 2, 5 with different modules in each place.
 */
export async function reorderModules(user: SessionUser, input: z.infer<typeof moduleOrderSchema>) {
  await connectDb();
  const course = await requireCourse(user.institutionId, input.courseId);
  const scope = { institutionId: user.institutionId, courseId: course._id };
  const current: { _id: unknown; order: number }[] = await Module.find(scope).select("order").sort({ order: 1 }).lean();
  const known = new Set(current.map(m => String(m._id)));
  if (input.ids.length !== current.length || new Set(input.ids).size !== current.length || !input.ids.every(id => known.has(id))) throw new HttpError(409, "The modules changed while you were reordering. Reload the page and try again.");
  const moves = input.ids.map((id, i) => ({ id, order: current[i].order, was: current.find(m => String(m._id) === id)!.order })).filter(m => m.order !== m.was);
  if (!moves.length) return { moved: 0 };
  const write = (pick: (m: (typeof moves)[number], i: number) => number) => Module.bulkWrite(moves.map((m, i) => ({ updateOne: { filter: { _id: m.id, ...scope }, update: { $set: { order: pick(m, i) } } } })));
  // Positions are unique within a course, so the modules that move are parked on negative positions before taking their new ones.
  await write((_, i) => -(i + 1));
  try {
    await write(m => m.order);
  } catch (error) {
    await write(m => m.was).catch(() => undefined);
    throw error;
  }
  await audit(user, { action: "module.reorder", targetType: "Course", targetId: course._id, summary: `Reordered the modules of "${course.name}" (${moves.length} moved)` });
  return { moved: moves.length };
}

const MATERIAL_LIST = { NOTE: "notes", VIDEO: "videos", PRACTICE: "practice" } as const;
const MATERIAL_NAME = { NOTE: "notes", VIDEO: "a video", PRACTICE: "a practice question" } as const;

/** Adds a note, YouTube video or practice question to a module's page. */
export async function addMaterial(user: SessionUser, moduleId: string, input: z.infer<typeof materialSchema>) {
  await connectDb();
  const item = await Module.findOne({ _id: moduleId, institutionId: user.institutionId });
  if (!item) throw notFound("Module");
  if (input.type === "NOTE") {
    let url = input.url;
    if (input.uploadId) {
      const upload = await Upload.findOne({ _id: input.uploadId, institutionId: user.institutionId, kind: "RESOURCE" });
      if (!upload) throw new HttpError(400, "That file was not uploaded or has expired");
      // Ties the file to the module so everyone in the institution who can see the module can open it.
      upload.moduleId = item._id;
      await upload.save();
      url = `/api/files/${upload._id}`;
    }
    item.notes.push({ title: input.title, url, kind: input.uploadId ? "FILE" : "LINK", addedBy: user.id });
  } else if (input.type === "VIDEO") {
    const id = youtubeId(input.url)!;
    if (item.videos.some((v: { youtubeId: string }) => v.youtubeId === id)) throw new HttpError(409, "That video is already on this module");
    item.videos.push({ title: input.title, youtubeId: id, addedBy: user.id });
  } else {
    item.practice.push({ title: input.title, url: input.url, difficulty: input.difficulty });
  }
  await item.save();
  await audit(user, { action: "module.material.add", targetType: "Module", targetId: item._id, summary: `Added ${MATERIAL_NAME[input.type]} "${input.title}" to "${item.name}"` });
  return item;
}

export async function removeMaterial(user: SessionUser, moduleId: string, type: keyof typeof MATERIAL_LIST, materialId: string) {
  await connectDb();
  const item = await Module.findOne({ _id: moduleId, institutionId: user.institutionId });
  if (!item) throw notFound("Module");
  const entry = item[MATERIAL_LIST[type]].id(materialId);
  if (!entry) throw notFound("Item");
  const title = entry.title;
  // An uploaded note is detached from the module, so its link stops working for students.
  const fileId = type === "NOTE" && entry.kind === "FILE" ? String(entry.url).split("/").pop() : null;
  entry.deleteOne();
  await item.save();
  if (fileId) await Upload.updateOne({ _id: fileId, institutionId: user.institutionId }, { $unset: { moduleId: 1 } });
  await audit(user, { action: "module.material.remove", targetType: "Module", targetId: item._id, summary: `Removed "${title}" from "${item.name}"` });
  return item;
}

/* ------------------------------------------------------------ assignments */

type ProblemInput = z.infer<typeof assignmentSchema>["problems"][number];

export async function withPoints(institutionId: string, problems: ProblemInput[]) {
  const { points } = await getSettings(institutionId);
  const defaults = { EASY: points.easy, MEDIUM: points.medium, HARD: points.hard };
  return problems.map(p => ({ title: p.title, url: p.url || undefined, difficulty: p.difficulty, kind: p.kind ?? "CODE", hints: p.hints ?? [], tags: [...new Set((p.tags ?? []).map(t => t.toLowerCase()))], points: p.points ?? defaults[p.difficulty] }));
}

export async function createAssignment(user: SessionUser, input: z.infer<typeof assignmentSchema>) {
  await requireCohortAccess(user, input.cohortId);
  // An assignment's module has to come from the course its cohort is studying.
  const course = await courseFor(user.institutionId, input.cohortId);
  if (!(await Module.exists({ _id: input.moduleId, institutionId: user.institutionId, courseId: course._id }))) throw new HttpError(400, `Pick a module from this cohort's course, ${course.name}`);
  const item = await Assignment.create({ ...input, institutionId: user.institutionId, problems: await withPoints(user.institutionId, input.problems) });
  await notifyCohortStudents(user.institutionId, input.cohortId, { type: "ASSIGNMENT", title: `New assignment: ${input.title}`, message: `${input.problems.length} problems to solve.`, link: `/assignments/${item._id}` });
  await audit(user, { action: "assignment.create", targetType: "Assignment", targetId: item._id, summary: `Set assignment "${input.title}"` });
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
  await audit(user, { action: "assignment.update", targetType: "Assignment", targetId: item._id, summary: `Edited assignment "${item.title}" (${Object.keys(input).join(", ")})` });
  return item;
}

/** Gives one student their own deadline, or removes it when the deadline is null. */
export async function setExtension(user: SessionUser, id: string, input: z.infer<typeof extensionSchema>) {
  await connectDb();
  const item = await Assignment.findOne({ _id: id, institutionId: user.institutionId });
  if (!item) throw notFound("Assignment");
  await requireCohortAccess(user, item.cohortId);
  const student = await User.findOne({ _id: input.studentId, institutionId: user.institutionId, cohortId: item.cohortId, role: "STUDENT" }).select("name").lean();
  if (!student) throw new HttpError(400, "That student is not in this assignment's cohort");
  item.extensions = item.extensions.filter((e: { studentId: unknown }) => String(e.studentId) !== input.studentId);
  if (input.deadline) item.extensions.push({ studentId: input.studentId, deadline: input.deadline, reason: input.reason });
  await item.save();
  if (input.deadline) await notify([input.studentId], { type: "ASSIGNMENT", title: `Deadline extended: ${item.title}`, message: `Your new deadline is ${input.deadline.toUTCString()}.`, link: `/assignments/${item._id}` });
  await audit(user, { action: input.deadline ? "extension.grant" : "extension.remove", targetType: "Assignment", targetId: item._id, summary: input.deadline ? `Extended "${item.title}" for ${student.name} to ${input.deadline.toISOString()}${input.reason ? ` (${input.reason})` : ""}` : `Removed ${student.name}'s extension on "${item.title}"` });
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
    // Moving to another cohort starts a fresh record there: earlier sessions and deadlines are not held against them.
    if (String(person.cohortId ?? "") !== String(input.cohortId ?? "") && person.role === "STUDENT") person.enrollmentDate = new Date();
    person.cohortId = input.cohortId ?? undefined;
  }
  if (input.enrollmentDate !== undefined) person.enrollmentDate = input.enrollmentDate;
  let password: string | undefined;
  if (input.resetPassword) {
    password = temporaryPassword();
    person.passwordHash = await hashPassword(password);
    person.mustChangePassword = true;
    // Signs the person out everywhere.
    person.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  }
  const before = person.isModified("status") ? ` (now ${person.status.toLowerCase()})` : "";
  await person.save();
  const changed = Object.keys(input).filter(k => k !== "resetPassword");
  if (changed.length) await audit(admin, { action: input.status ? `person.${input.status === "ACTIVE" ? "activate" : "deactivate"}` : "person.update", targetType: "User", targetId: person._id, summary: `Edited ${person.name}: ${changed.join(", ")}${before}` });
  if (password) await audit(admin, { action: "person.reset-password", targetType: "User", targetId: person._id, summary: `Reset the password for ${person.name}` });
  return { id: String(person._id), temporaryPassword: password };
}

/* ---------------------------------------------------------------- cohorts */

export async function updateCohort(admin: SessionUser, id: string, input: z.infer<typeof cohortPatchSchema>) {
  await connectDb();
  const cohort = await Cohort.findOne({ _id: id, institutionId: admin.institutionId });
  if (!cohort) throw notFound("Cohort");
  if (admin.role !== "ADMIN") {
    const mine = await staffCohortIds(admin);
    if (!mine?.includes(String(cohort._id))) throw forbidden();
    if (input.instructorIds) throw new HttpError(403, "Only an admin can change who teaches a cohort");
  }
  if (input.instructorIds) {
    const valid = await User.countDocuments({ _id: { $in: input.instructorIds }, institutionId: admin.institutionId, role: "INSTRUCTOR" });
    if (valid !== new Set(input.instructorIds).size) throw new HttpError(400, "Every instructor must belong to your institution");
    cohort.instructorIds = input.instructorIds;
    // The list being saved is the whole truth: an instructor left off it who had this as their own cohort is unlinked there too.
    await User.updateMany({ institutionId: admin.institutionId, role: "INSTRUCTOR", cohortId: cohort._id, _id: { $nin: input.instructorIds } }, { $unset: { cohortId: 1 } });
  }
  if (input.courseId) cohort.courseId = (await requireCourse(admin.institutionId, input.courseId))._id;
  for (const key of ["name", "code", "startDate", "endDate", "status", "messagesOff", "officeHoursOff"] as const) if (input[key] !== undefined) cohort.set(key, input[key]);
  if (cohort.startDate && cohort.endDate && cohort.endDate <= cohort.startDate) throw new HttpError(400, "End date must follow start date");
  try { await cohort.save(); } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new HttpError(409, "Another cohort already uses that short code");
    throw error;
  }
  await audit(admin, { action: "cohort.update", targetType: "Cohort", targetId: cohort._id, summary: `Edited cohort "${cohort.name}" (${Object.keys(input).join(", ")})` });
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
  if (session.status !== before.status) await audit(user, { action: `session.${session.status.toLowerCase()}`, targetType: "Session", targetId: session._id, summary: `Marked session "${session.title}" ${session.status.toLowerCase()}` });
  else await audit(user, { action: "session.update", targetType: "Session", targetId: session._id, summary: `Edited session "${session.title}" (${Object.keys(input).join(", ")})` });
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
  const student = await User.findOne({ _id: input.studentId, institutionId: user.institutionId, cohortId: session.cohortId, role: "STUDENT" }).select("name").lean();
  if (!student) throw new HttpError(400, "That student is not in this session's cohort");
  const previous = await Attendance.findOne({ sessionId: session._id, studentId: input.studentId }).select("status").lean();
  const record = await Attendance.findOneAndUpdate(
    { sessionId: session._id, studentId: input.studentId },
    { status: input.status, source: "MANUAL", overrideReason: input.reason || `Set by ${user.name}`, markedAt: new Date() },
    { upsert: true, returnDocument: "after", runValidators: true }
  );
  await notify([input.studentId], { type: "ATTENDANCE", title: `Attendance updated: ${input.status.toLowerCase()}`, message: session.title, link: `/sessions/${session._id}` });
  await audit(user, { action: "attendance.override", targetType: "Session", targetId: session._id, summary: `Set ${student.name}'s attendance for "${session.title}" to ${input.status.toLowerCase()} (was ${previous?.status?.toLowerCase() ?? "not recorded"})${input.reason ? `: ${input.reason}` : ""}` });
  return record;
}

/* ------------------------------------------------------- recurring sessions */

type SessionInput = z.infer<typeof sessionSchema>;

/** The start times a repeating session expands to. Weekdays are judged in the scheduler's timezone. */
export function occurrences(startsAt: Date, repeat: SessionInput["repeat"]) {
  if (!repeat || (repeat.weeks <= 1 && !repeat.weekdays?.length)) return [startsAt];
  const offsetMs = (repeat.tzOffset ?? 0) * 60_000;
  const localDay = new Date(startsAt.getTime() - offsetMs).getUTCDay();
  const days = repeat.weekdays?.length ? [...new Set(repeat.weekdays)] : [localDay];
  const dates: Date[] = [];
  for (let week = 0; week < repeat.weeks; week++) {
    for (const day of days) {
      const date = new Date(startsAt.getTime() + (week * 7 + (day - localDay)) * 86_400_000);
      if (date >= startsAt) dates.push(date);
    }
  }
  return dates.sort((a, b) => a.getTime() - b.getTime()).slice(0, 60);
}

export async function createSessions(user: SessionUser, input: SessionInput) {
  const institutionId = user.institutionId;
  await requireCohortAccess(user, input.cohortId);
  if (user.role === "INSTRUCTOR" && input.instructorId !== user.id) throw forbidden();
  if (!(await User.exists({ _id: input.instructorId, institutionId, role: "INSTRUCTOR", status: "ACTIVE" }))) throw new HttpError(400, "That instructor does not exist in your institution");
  if (input.moduleId && !(await Module.exists({ _id: input.moduleId, institutionId }))) throw new HttpError(400, "That module does not exist in your institution");
  const { repeat, ...fields } = input;
  const length = input.endsAt.getTime() - input.startsAt.getTime();
  const starts = occurrences(input.startsAt, repeat);
  const sessions = await Session.create(starts.map(startsAt => ({ ...fields, institutionId, startsAt, endsAt: new Date(startsAt.getTime() + length) })));
  const many = sessions.length > 1;
  await notifyCohortStudents(institutionId, input.cohortId, {
    type: "SESSION", title: many ? `${sessions.length} new sessions: ${input.title}` : `New session: ${input.title}`,
    message: `${many ? "First one starts" : "Starts"} ${starts[0].toUTCString()}.`, link: many ? "/calendar" : `/sessions/${sessions[0]._id}`,
  });
  await audit(user, { action: "session.create", targetType: "Session", targetId: sessions[0]._id, summary: `Scheduled ${many ? `${sessions.length} sessions` : "a session"}: "${input.title}"` });
  return sessions;
}

/* --------------------------------------------------------------- settings */

export async function updateSettings(admin: SessionUser, input: z.infer<typeof settingsSchema>) {
  await connectDb();
  const set: Record<string, unknown> = {};
  const { name, points, rubric, ...numbers } = input;
  if (name !== undefined) set.name = name;
  for (const [key, value] of Object.entries(numbers)) if (value !== undefined) set[`settings.${key}`] = value;
  for (const [key, value] of Object.entries(points ?? {})) if (value !== undefined) set[`settings.points.${key}`] = value;
  if (rubric) {
    const criteria = rubric.map(line => { const [label, max] = line.split(":"); return { key: criterionKey(label), label: label.trim(), max: Number(max) }; });
    if (new Set(criteria.map(c => c.key)).size !== criteria.length) throw new HttpError(400, "Rubric criteria must have different names");
    if (criteria.some(c => c.max < 1)) throw new HttpError(400, "Each rubric maximum must be at least 1");
    set["settings.rubric"] = criteria;
  }
  await Institution.updateOne({ _id: admin.institutionId }, { $set: set });
  await audit(admin, { action: "settings.update", targetType: "Institution", targetId: admin.institutionId, summary: `Changed settings: ${Object.keys(input).join(", ")}` });
}

/* ------------------------------------------------------------ bulk import */

export type ImportResult = { row: number; name: string; email: string; role: string; cohort: string; error?: string; temporaryPassword?: string };

const HEADERS: Record<string, string> = { name: "name", "full name": "name", email: "email", "email address": "email", role: "role", cohort: "cohortCode", "cohort code": "cohortCode", cohortcode: "cohortCode", leetcode: "leetcodeUsername", "leetcode username": "leetcodeUsername", leetcodeusername: "leetcodeUsername" };

/** Validates every row and, when asked to commit, creates the valid ones. Invalid rows are never written. */
export async function importPeople(admin: SessionUser, rows: Record<string, string>[], commit: boolean) {
  await connectDb();
  const cohorts = await Cohort.find({ institutionId: admin.institutionId }).select("code name").lean();
  const byCode = new Map<string, { _id: unknown; name: string }>(cohorts.map((c: { _id: unknown; code: string; name: string }) => [c.code.toLowerCase(), c]));
  const seen = new Set<string>();
  const parsed = rows.map((raw, index) => {
    const row: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) { const field = HEADERS[key.trim().toLowerCase()]; if (field) row[field] = String(value ?? "").trim(); }
    if (row.role) row.role = row.role.toUpperCase();
    else row.role = "STUDENT";
    for (const key of ["cohortCode", "leetcodeUsername"]) if (!row[key]) delete row[key];
    const result = importRowSchema.safeParse(row);
    const base = { row: index + 2, name: row.name ?? "", email: (row.email ?? "").toLowerCase(), role: row.role, cohort: row.cohortCode ?? "" };
    if (!result.success) return { ...base, error: result.error.issues.map(i => i.message).join("; ") };
    const cohort = result.data.cohortCode ? byCode.get(result.data.cohortCode.toLowerCase()) : undefined;
    if (result.data.cohortCode && !cohort) return { ...base, error: `No cohort with code "${result.data.cohortCode}"` };
    if (seen.has(result.data.email)) return { ...base, error: "This email appears more than once in the file" };
    seen.add(result.data.email);
    return { ...base, data: result.data, cohortId: cohort?._id, cohort: cohort?.name ?? "" };
  });
  const existing = new Set((await User.find({ email: { $in: [...seen] } }).distinct("email")).map(String));
  const results: (ImportResult & { data?: z.infer<typeof importRowSchema>; cohortId?: unknown })[] = parsed.map(r => ("data" in r && existing.has(r.email) ? { ...r, data: undefined, error: "An account with this email already exists" } : r));

  if (commit) {
    const valid = results.filter(r => r.data);
    const institutionName = (await getSettings(admin.institutionId)).name;
    // Imported accounts get long random passwords, so a lower hashing cost is safe and keeps large imports quick.
    const bcrypt = (await import("bcryptjs")).default;
    for (const r of valid) {
      r.temporaryPassword = temporaryPassword();
      const created = await User.create({
        name: r.data!.name, email: r.email, role: r.data!.role, cohortId: r.cohortId, leetcodeUsername: r.data!.leetcodeUsername, institutionId: admin.institutionId,
        passwordHash: await bcrypt.hash(r.temporaryPassword, 10), mustChangePassword: true, status: "ACTIVE", enrollmentDate: r.data!.role === "STUDENT" ? new Date() : undefined,
      });
      await sendInvite(created, institutionName);
    }
    if (valid.length) await audit(admin, { action: "person.import", targetType: "User", summary: `Imported ${valid.length} people from a file` });
  }
  return {
    committed: commit,
    valid: results.filter(r => !r.error).length,
    invalid: results.filter(r => r.error).length,
    rows: results.map(({ row, name, email, role, cohort, error, temporaryPassword }) => ({ row, name, email, role, cohort, error, temporaryPassword })),
  };
}
