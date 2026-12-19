import { connectDb } from "./db";
import { DirectMessage, OfficeSlot,
  Absence, Activity, Announcement, Assignment, Attendance, Cohort, CohortRequest, Course, DailySolve, HintUse, LearnDone, Mistake, MockRound,
  Module, Notification, PeerReview, Post, Practice, Pulse, Quiz, QuizAttempt, Revision, Session, Submission, Upload, User, SessionFeedback, SheetDone, StudyFocus, StudyTask } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, forbidden, notFound } from "./http";
import { audit } from "./audit";
import { objectStore } from "./storage";
import { requireManagedSession } from "./manage";

/** Removes stored files and their records. A file that is already gone never blocks the deletion. */
async function removeUploads(query: Record<string, unknown>) {
  const uploads: { _id: unknown; key: string }[] = await Upload.find(query).select("key").lean();
  const store = objectStore();
  await Promise.all(uploads.map(u => store.delete(u.key).catch(() => undefined)));
  await Upload.deleteMany({ _id: { $in: uploads.map(u => u._id) } });
}

/** Everything a student produced. Other people's records that merely mention them are tidied, not deleted. */
async function wipeStudent(institutionId: string, id: string) {
  const submissions = await Submission.find({ institutionId, studentId: id }).distinct("_id");
  const posts = await Post.find({ institutionId, authorId: id }).distinct("_id");
  await Promise.all([
    PeerReview.deleteMany({ institutionId, $or: [{ submissionId: { $in: submissions } }, { reviewerId: id }] }),
    Submission.deleteMany({ _id: { $in: submissions } }),
    Attendance.deleteMany({ studentId: id }),
    SessionFeedback.deleteMany({ studentId: id }),
    SheetDone.deleteMany({ userId: id }),
    StudyTask.deleteMany({ userId: id }),
    StudyFocus.deleteMany({ userId: id }),
    Absence.deleteMany({ institutionId, studentId: id }),
    QuizAttempt.deleteMany({ institutionId, studentId: id }),
    DailySolve.deleteMany({ institutionId, studentId: id }),
    HintUse.deleteMany({ institutionId, studentId: id }),
    Revision.deleteMany({ institutionId, studentId: id }),
    Mistake.deleteMany({ institutionId, studentId: id }),
    Pulse.deleteMany({ institutionId, studentId: id }),
    LearnDone.deleteMany({ userId: id }),
    DirectMessage.deleteMany({ institutionId, studentId: id }),
    OfficeSlot.updateMany({ institutionId, studentId: id }, { $unset: { studentId: 1, topic: 1, bookedAt: 1 } }),
    CohortRequest.deleteMany({ userId: id }),
    Activity.deleteMany({ institutionId, userId: id }),
    Notification.deleteMany({ userId: id }),
    Post.deleteMany({ institutionId, $or: [{ _id: { $in: posts } }, { parentId: { $in: posts } }] }),
    Assignment.updateMany({ institutionId, "extensions.studentId": id }, { $pull: { extensions: { studentId: id } } }),
    MockRound.updateMany({ institutionId }, { $pull: { pairs: { $or: [{ a: id }, { b: id }, { c: id }] }, feedback: { $or: [{ from: id }, { to: id }] } } }),
    removeUploads({ institutionId, ownerId: id }),
  ]);
}

/** What an instructor made stays, handed to the admin, so sessions, feedback and answers do not lose their author. */
async function handOver(institutionId: string, id: string, to: string) {
  const cohorts: { _id: unknown; instructorIds?: unknown[] }[] = await Cohort.find({ institutionId, instructorIds: id }).select("instructorIds").lean();
  // A session goes to a co-instructor of its cohort when there is one, otherwise to the admin.
  // Private conversations and office hours are personal to the instructor, so they go with the account.
  await Promise.all([DirectMessage.deleteMany({ institutionId, staffId: id }), OfficeSlot.deleteMany({ institutionId, instructorId: id })]);
  for (const c of cohorts) {
    const other = (c.instructorIds ?? []).map(String).find(x => x !== id);
    await Session.updateMany({ institutionId, cohortId: c._id, instructorId: id }, { instructorId: other ?? to });
  }
  await Promise.all([
    Session.updateMany({ institutionId, instructorId: id }, { instructorId: to }),
    Cohort.updateMany({ institutionId, instructorIds: id }, { $pull: { instructorIds: id } }),
    Announcement.updateMany({ institutionId, authorId: id }, { authorId: to }),
    Quiz.updateMany({ institutionId, createdBy: id }, { createdBy: to }),
    MockRound.updateMany({ institutionId, createdBy: id }, { createdBy: to }),
    Post.updateMany({ institutionId, authorId: id }, { authorId: to }),
    Upload.updateMany({ institutionId, ownerId: id }, { ownerId: to }),
    Absence.updateMany({ institutionId, decidedBy: id }, { decidedBy: to }),
    Submission.updateMany({ institutionId, "evaluation.evaluatorId": id }, { "evaluation.evaluatorId": to }),
    Submission.updateMany({ institutionId, "versions.evaluation.evaluatorId": id }, { $set: { "versions.$[v].evaluation.evaluatorId": to } }, { arrayFilters: [{ "v.evaluation.evaluatorId": id }] }),
    Submission.updateMany({ institutionId, "versions.comments.authorId": id }, { $set: { "versions.$[].comments.$[c].authorId": to } }, { arrayFilters: [{ "c.authorId": id }] }),
    Activity.deleteMany({ institutionId, userId: id }),
    Notification.deleteMany({ userId: id }),
  ]);
}

/** Permanently removes a student or an instructor. Admin accounts are never deleted this way. */
export async function deletePerson(admin: SessionUser, id: string) {
  if (admin.role !== "ADMIN") throw forbidden();
  await connectDb();
  const person = await User.findOne({ _id: id, institutionId: admin.institutionId });
  if (!person) throw notFound("Person");
  if (id === admin.id) throw new HttpError(400, "You cannot delete your own account");
  if (person.role === "ADMIN") throw new HttpError(400, "Admin accounts cannot be deleted here");
  if (person.role === "STUDENT") await wipeStudent(admin.institutionId, id);
  else await handOver(admin.institutionId, id, admin.id);
  await person.deleteOne();
  await audit(admin, { action: "person.delete", targetType: "User", targetId: person._id, summary: `Deleted ${person.role.toLowerCase()} "${person.name}" (${person.email})` });
  return { deleted: true, role: person.role as string };
}

/** What deleting a cohort would remove, shown before the admin confirms. */
export async function cohortContents(institutionId: string, id: string) {
  await connectDb();
  const [students, sessions, assignments, submissions, quizzes] = await Promise.all([
    User.countDocuments({ institutionId, cohortId: id, role: "STUDENT" }), Session.countDocuments({ institutionId, cohortId: id }),
    Assignment.countDocuments({ institutionId, cohortId: id }), Submission.countDocuments({ institutionId, cohortId: id }), Quiz.countDocuments({ institutionId, cohortId: id }),
  ]);
  return { students, sessions, assignments, submissions, quizzes };
}

/**
 * Permanently removes a cohort with its sessions, attendance, assignments, submissions, quizzes and discussions.
 * The people stay: its students keep their accounts and must join another cohort, and its instructors are untouched.
 */
export async function deleteCohort(admin: SessionUser, id: string) {
  if (admin.role !== "ADMIN") throw forbidden();
  await connectDb();
  const cohort = await Cohort.findOne({ _id: id, institutionId: admin.institutionId });
  if (!cohort) throw notFound("Cohort");
  const scope = { institutionId: admin.institutionId, cohortId: id };
  const [sessions, assignments, quizzes, contents] = await Promise.all([Session.find(scope).distinct("_id"), Assignment.find(scope).distinct("_id"), Quiz.find(scope).distinct("_id"), cohortContents(admin.institutionId, id)]);
  await Promise.all([
    Attendance.deleteMany({ sessionId: { $in: sessions } }),
    SessionFeedback.deleteMany({ sessionId: { $in: sessions } }),
    Absence.deleteMany(scope),
    PeerReview.deleteMany(scope),
    Submission.deleteMany(scope),
    HintUse.deleteMany({ institutionId: admin.institutionId, assignmentId: { $in: assignments } }),
    Revision.deleteMany(scope),
    QuizAttempt.deleteMany({ institutionId: admin.institutionId, $or: [{ cohortId: id }, { quizId: { $in: quizzes } }] }),
    Announcement.deleteMany(scope),
    Post.deleteMany(scope),
    DailySolve.deleteMany(scope),
    Mistake.deleteMany(scope),
    MockRound.deleteMany(scope),
    Pulse.deleteMany(scope),
    Activity.deleteMany(scope),
    CohortRequest.deleteMany(scope),
    removeUploads(scope),
  ]);
  await Promise.all([Session.deleteMany(scope), Assignment.deleteMany(scope), Quiz.deleteMany(scope)]);
  await User.updateMany(scope, { $unset: { cohortId: 1 } });
  await cohort.deleteOne();
  await audit(admin, { action: "cohort.delete", targetType: "Cohort", targetId: cohort._id, summary: `Deleted cohort "${cohort.name}" with ${contents.sessions} sessions, ${contents.assignments} assignments and ${contents.submissions} submissions; ${contents.students} students left without a cohort` });
  return { deleted: true, ...contents };
}

type ModuleDoc = { _id: unknown; name: string; status?: string; notes: unknown[]; videos: unknown[]; practice: unknown[]; set(values: Record<string, unknown>): void; save(): Promise<unknown>; deleteOne(): Promise<unknown> };
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const itemsIn = (m: ModuleDoc) => m.notes.length + m.videos.length + m.practice.length;

/** Says what is built on a module, for example "2 assignments and 1 session", or nothing when it is free to delete. */
async function moduleUse(institutionId: string, id: unknown) {
  const scope = { institutionId, moduleId: id };
  const [assignments, sessions] = await Promise.all([Assignment.countDocuments(scope), Session.countDocuments(scope)]);
  return [assignments && count(assignments, "assignment"), sessions && count(sessions, "session")].filter(Boolean).join(" and ");
}

/** Removes the files uploaded as a module's notes and what students ticked off or opened in it. `views` also forgets that they opened the module itself. */
async function forgetMaterials(institutionId: string, id: unknown, views: boolean) {
  const scope = { institutionId, moduleId: id };
  await Promise.all([
    LearnDone.deleteMany(scope),
    // Activity keys a module view by the module's id and an opened item by "<module id>:<item>".
    Activity.deleteMany({ institutionId, type: { $in: views ? ["MODULE_VIEW", "MATERIAL_OPEN"] : ["MATERIAL_OPEN"] }, refId: new RegExp(`^${id}${views ? "(:|$)" : ":"}`) }),
    removeUploads(scope),
  ]);
}

async function wipeModule(user: SessionUser, item: ModuleDoc, log = true) {
  const scope = { institutionId: user.institutionId, moduleId: item._id };
  await Promise.all([
    forgetMaterials(user.institutionId, item._id, true),
    Quiz.updateMany(scope, { $unset: { moduleId: 1 } }),
    StudyTask.updateMany({ institutionId: user.institutionId, kind: "NOTES", refId: item._id }, { $unset: { refId: 1 } }),
  ]);
  await item.deleteOne();
  if (log) await audit(user, { action: "module.delete", targetType: "Module", targetId: item._id as never, summary: `Deleted module "${item.name}" with ${item.notes.length} notes, ${item.videos.length} videos and ${item.practice.length} practice questions` });
}

/**
 * Permanently removes a module with its notes, videos and practice questions, the files uploaded as its notes,
 * and what students ticked off or opened in it. A module that assignments or sessions are built on is refused,
 * so no student's work or attendance loses its place in the curriculum.
 */
export async function deleteModule(user: SessionUser, id: string) {
  if (user.role === "STUDENT") throw forbidden();
  await connectDb();
  const item = await Module.findOne({ _id: id, institutionId: user.institutionId });
  if (!item) throw notFound("Module");
  const used = await moduleUse(user.institutionId, id);
  if (used) throw new HttpError(409, `This module is used by ${used}. Move or delete those first, or set the module to draft to hide it.`);
  await wipeModule(user, item);
  return { deleted: true };
}

/**
 * One action on several modules at once: publish them, move them to draft, delete them,
 * or only empty them of their notes, videos and practice questions.
 * A module that work is built on is never deleted here: it is skipped and named, and the rest go ahead.
 */
export async function bulkModules(user: SessionUser, input: { ids: string[]; what: "publish" | "draft" | "modules" | "contents" }) {
  if (user.role === "STUDENT") throw forbidden();
  await connectDb();
  const found: ModuleDoc[] = await Module.find({ _id: { $in: input.ids }, institutionId: user.institutionId }).sort({ order: 1 });
  const skipped: { name: string; reason: string }[] = [];
  let done = 0, items = 0;
  if (input.what === "publish" || input.what === "draft") {
    const status = input.what === "publish" ? "PUBLISHED" : "DRAFT";
    // Modules already in that state are left alone and not counted.
    const changing = found.filter(m => (m.status ?? "PUBLISHED") !== status);
    if (changing.length) {
      await Module.updateMany({ _id: { $in: changing.map(m => m._id) }, institutionId: user.institutionId }, { status });
      await audit(user, { action: `module.${input.what}`, targetType: "Module", targetId: changing[0]._id as never, summary: `${status === "PUBLISHED" ? "Published" : "Moved to draft"} ${count(changing.length, "module")}: ${changing.map(m => m.name).join(", ")}`.slice(0, 500) });
    }
    return { what: input.what, done: changing.length, items: 0, skipped };
  }
  for (const item of found) {
    const inside = itemsIn(item);
    if (input.what === "modules") {
      const used = await moduleUse(user.institutionId, item._id);
      if (used) { skipped.push({ name: item.name, reason: `used by ${used}` }); continue; }
      await wipeModule(user, item);
    } else {
      if (!inside) continue;
      item.set({ notes: [], videos: [], practice: [] });
      await item.save();
      await forgetMaterials(user.institutionId, item._id, false);
      await audit(user, { action: "module.clear", targetType: "Module", targetId: item._id as never, summary: `Removed all ${count(inside, "item")} from "${item.name}"` });
    }
    done++;
    items += inside;
  }
  return { what: input.what, done, items, skipped };
}

/**
 * Permanently removes a course with its modules, everything in them, and its daily problems.
 * Refused while a cohort studies the course, while work is built on any of its modules, or when it is the only course.
 */
export async function deleteCourse(admin: SessionUser, id: string) {
  if (admin.role !== "ADMIN") throw forbidden();
  await connectDb();
  const institutionId = admin.institutionId;
  const course = await Course.findOne({ _id: id, institutionId });
  if (!course) throw notFound("Course");
  if ((await Course.countDocuments({ institutionId })) <= 1) throw new HttpError(400, "This is the only course. Create another one before deleting it.");
  const cohorts: { name: string }[] = await Cohort.find({ institutionId, courseId: id }).select("name").lean();
  if (cohorts.length) throw new HttpError(409, `${cohorts.map(c => c.name).join(", ")} ${cohorts.length === 1 ? "studies" : "study"} this course. Move ${cohorts.length === 1 ? "it" : "them"} to another course first.`);
  const modules: ModuleDoc[] = await Module.find({ institutionId, courseId: id });
  const used = (await Promise.all(modules.map(async m => ({ name: m.name, by: await moduleUse(institutionId, m._id) })))).filter(m => m.by);
  if (used.length) throw new HttpError(409, `Work is still built on ${used.map(m => `${m.name} (${m.by})`).join(", ")}. Move or delete that first.`);
  for (const item of modules) await wipeModule(admin, item, false);
  const problems = await Practice.find({ institutionId, courseId: id }).distinct("_id");
  await DailySolve.deleteMany({ institutionId, practiceId: { $in: problems } });
  await Practice.deleteMany({ _id: { $in: problems } });
  await course.deleteOne();
  await audit(admin, { action: "course.delete", targetType: "Course", targetId: course._id, summary: `Deleted course "${course.name}" with ${count(modules.length, "module")} and ${count(problems.length, "daily problem")}` });
  return { deleted: true, modules: modules.length, problems: problems.length };
}

/**
 * Permanently removes a session with its attendance, absence requests, feedback, discussion and uploaded resources.
 * Unlike cancelling, nothing is kept: students' attendance figures no longer count this class.
 */
export async function deleteSession(user: SessionUser, id: string) {
  const session = await requireManagedSession(user, id);
  const institutionId = user.institutionId;
  const files = (session.resources as { kind?: string; url: string }[]).filter(r => r.kind === "FILE").map(r => r.url.split("/").pop());
  const attendance = await Attendance.countDocuments({ sessionId: id });
  await Promise.all([
    Attendance.deleteMany({ sessionId: id }),
    SessionFeedback.deleteMany({ sessionId: id }),
    Absence.deleteMany({ institutionId, sessionId: id }),
    Post.deleteMany({ institutionId, targetType: "SESSION", targetId: id }),
    // Notifications about the session would lead nowhere once it is gone.
    Notification.deleteMany({ link: `/sessions/${id}` }),
    removeUploads({ institutionId, _id: { $in: files } }),
  ]);
  await session.deleteOne();
  await audit(user, { action: "session.delete", targetType: "Session", targetId: session._id, summary: `Deleted session "${session.title}" with ${count(attendance, "attendance record")}` });
  return { deleted: true };
}
