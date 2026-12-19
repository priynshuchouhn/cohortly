import { connectDb } from "./db";
import { DirectMessage, OfficeSlot,
  Absence, Activity, Announcement, Assignment, Attendance, Cohort, CohortRequest, DailySolve, HintUse, LearnDone, Mistake, MockRound,
  Module, Notification, PeerReview, Post, Pulse, Quiz, QuizAttempt, Revision, Session, Submission, Upload, User, SessionFeedback, SheetDone, StudyFocus, StudyTask } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, forbidden, notFound } from "./http";
import { audit } from "./audit";
import { objectStore } from "./storage";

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

/**
 * Permanently removes a module with its notes, videos and practice questions, the files uploaded as its notes,
 * and what students ticked off or opened in it. A module that assignments or sessions are built on is refused,
 * so no student's work or attendance loses its place in the curriculum.
 */
export async function deleteModule(user: SessionUser, id: string) {
  if (user.role === "STUDENT") throw forbidden();
  await connectDb();
  const scope = { institutionId: user.institutionId, moduleId: id };
  const item = await Module.findOne({ _id: id, institutionId: user.institutionId });
  if (!item) throw notFound("Module");
  const [assignments, sessions] = await Promise.all([Assignment.countDocuments(scope), Session.countDocuments(scope)]);
  if (assignments || sessions) {
    const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const used = [assignments && count(assignments, "assignment"), sessions && count(sessions, "session")].filter(Boolean).join(" and ");
    throw new HttpError(409, `This module is used by ${used}. Move or delete those first, or set the module to draft to hide it.`);
  }
  await Promise.all([
    LearnDone.deleteMany(scope),
    // Activity keys a module view by the module's id and an opened item by "<module id>:<item>".
    Activity.deleteMany({ institutionId: user.institutionId, type: { $in: ["MODULE_VIEW", "MATERIAL_OPEN"] }, refId: new RegExp(`^${id}(:|$)`) }),
    Quiz.updateMany(scope, { $unset: { moduleId: 1 } }),
    StudyTask.updateMany({ institutionId: user.institutionId, kind: "NOTES", refId: id }, { $unset: { refId: 1 } }),
    removeUploads(scope),
  ]);
  await item.deleteOne();
  await audit(user, { action: "module.delete", targetType: "Module", targetId: item._id, summary: `Deleted module "${item.name}" with ${item.notes.length} notes, ${item.videos.length} videos and ${item.practice.length} practice questions` });
  return { deleted: true };
}
