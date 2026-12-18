import type { z } from "zod";
import { connectDb } from "./db";
import { Absence, Assignment, Attendance, Cohort, DailySolve, PeerReview, Post, Session, Submission, User } from "./models";
import { levelFor, xpFor } from "./fun";
import { courseFor } from "./courses";
import type { SessionUser } from "./auth";
import { HttpError, forbidden, notFound } from "./http";
import { notify } from "./notify";
import { audit } from "./audit";
import { leaderboard } from "./reports";
import { eligibility, staffCohortIds } from "./services";
import { requireManagedSession } from "./manage";
import type { absenceSchema, postSchema } from "./validation";

/* ------------------------------------------------------------ discussions */

type TargetType = "ASSIGNMENT" | "SESSION";

/** The assignment or session a thread hangs off, if the user's cohorts include it. */
export async function discussionTarget(user: SessionUser, targetType: TargetType, targetId: string) {
  await connectDb();
  const model = targetType === "ASSIGNMENT" ? Assignment : Session;
  const target = await model.findOne({ _id: targetId, institutionId: user.institutionId }).select("cohortId title instructorId").lean();
  if (!target) throw notFound("Discussion");
  const cohorts = await staffCohortIds(user);
  if (cohorts && !cohorts.includes(String(target.cohortId))) throw notFound("Discussion");
  return target as { _id: unknown; cohortId: unknown; title: string; instructorId?: unknown };
}

export type Thread = { id: string; body: string; author: string; staff: boolean; mine: boolean; createdAt: string; replies: Omit<Thread, "replies">[] };

export async function listThreads(user: SessionUser, targetType: TargetType, targetId: string): Promise<Thread[]> {
  await discussionTarget(user, targetType, targetId);
  const posts = await Post.find({ targetType, targetId }).populate("authorId", "name role").sort({ createdAt: 1 }).lean();
  type Row = { _id: unknown; parentId?: unknown; body: string; createdAt: Date; authorId?: { _id: unknown; name?: string; role?: string } };
  const shape = (p: Row) => ({
    id: String(p._id), body: p.body, author: p.authorId?.name ?? "Former member", staff: p.authorId?.role !== "STUDENT", mine: String(p.authorId?._id) === user.id, createdAt: new Date(p.createdAt).toISOString(),
  });
  const rows = posts as Row[];
  return rows.filter(p => !p.parentId).map(p => ({ ...shape(p), replies: rows.filter(r => String(r.parentId) === String(p._id)).map(shape) }));
}

export async function createPost(user: SessionUser, input: z.infer<typeof postSchema>) {
  const target = await discussionTarget(user, input.targetType, input.targetId);
  let parent: { _id: unknown; authorId: unknown } | null = null;
  if (input.parentId) {
    parent = await Post.findOne({ _id: input.parentId, targetType: input.targetType, targetId: input.targetId, parentId: null }).select("authorId").lean();
    if (!parent) throw new HttpError(400, "That question no longer exists");
  }
  const post = await Post.create({ institutionId: user.institutionId, cohortId: target.cohortId, targetType: input.targetType, targetId: input.targetId, parentId: input.parentId, authorId: user.id, body: input.body });
  const link = `/${input.targetType === "ASSIGNMENT" ? "assignments" : "sessions"}/${input.targetId}`;
  if (parent) {
    if (String(parent.authorId) !== user.id) await notify([parent.authorId], { type: "DISCUSSION", title: `${user.name} replied to your question`, message: input.body, link });
  } else if (user.role === "STUDENT") {
    // New questions reach whoever teaches the cohort.
    const cohort = await Cohort.findById(target.cohortId).select("instructorIds").lean();
    const assigned = await User.find({ institutionId: user.institutionId, cohortId: target.cohortId, role: "INSTRUCTOR", status: "ACTIVE" }).distinct("_id");
    await notify([...(cohort?.instructorIds ?? []), ...assigned, target.instructorId], { type: "DISCUSSION", title: `New question on ${target.title}`, message: input.body, link });
  }
  return post;
}

export async function deletePost(user: SessionUser, id: string) {
  await connectDb();
  const post = await Post.findOne({ _id: id, institutionId: user.institutionId });
  if (!post) throw notFound("Post");
  if (user.role === "STUDENT" && String(post.authorId) !== user.id) throw forbidden();
  if (user.role === "INSTRUCTOR" && !(await staffCohortIds(user))?.includes(String(post.cohortId))) throw forbidden();
  await Post.deleteMany({ $or: [{ _id: post._id }, { parentId: post._id }] });
  if (String(post.authorId) !== user.id) await audit(user, { action: "discussion.remove", targetType: "Post", targetId: post._id, summary: "Removed a discussion post written by someone else" });
}

/* --------------------------------------------------------------- absences */

export async function requestAbsence(user: SessionUser, input: z.infer<typeof absenceSchema>) {
  if (!user.cohortId) throw new HttpError(403, "You are not enrolled in a cohort");
  await connectDb();
  const session = await Session.findOne({ _id: input.sessionId, institutionId: user.institutionId, cohortId: user.cohortId, status: "SCHEDULED" }).lean();
  if (!session) throw notFound("Session");
  if (new Date(session.startsAt) <= new Date()) throw new HttpError(409, "Absence requests must be made before the session starts");
  const request = await Absence.findOneAndUpdate(
    { sessionId: input.sessionId, studentId: user.id },
    { $set: { reason: input.reason, status: "PENDING" }, $unset: { decidedBy: 1, decidedAt: 1 }, $setOnInsert: { institutionId: user.institutionId, cohortId: user.cohortId } },
    { upsert: true, returnDocument: "after" }
  );
  await notify([session.instructorId], { type: "ABSENCE", title: `${user.name} asked to miss ${session.title}`, message: input.reason, link: `/attendance/${session._id}` });
  return request;
}

export async function decideAbsence(user: SessionUser, id: string, status: "APPROVED" | "DECLINED") {
  await connectDb();
  const request = await Absence.findOne({ _id: id, institutionId: user.institutionId });
  if (!request) throw notFound("Request");
  const session = await requireManagedSession(user, String(request.sessionId));
  request.status = status;
  request.decidedBy = user.id;
  request.decidedAt = new Date();
  await request.save();
  const record = { sessionId: request.sessionId, studentId: request.studentId };
  if (status === "APPROVED") {
    await Attendance.findOneAndUpdate(record, { status: "EXCUSED", source: "MANUAL", overrideReason: `Approved absence: ${request.reason}`, markedAt: new Date() }, { upsert: true });
  } else {
    await Attendance.deleteOne({ ...record, status: "EXCUSED" });
  }
  const student = await User.findById(request.studentId).select("name").lean();
  await notify([request.studentId], { type: "ABSENCE", title: `Absence ${status.toLowerCase()}: ${session.title}`, link: `/sessions/${session._id}` });
  await audit(user, { action: `absence.${status.toLowerCase()}`, targetType: "Session", targetId: session._id, summary: `${status === "APPROVED" ? "Approved" : "Declined"} ${student?.name ?? "a student"}'s absence from "${session.title}"` });
  return request;
}

/* ------------------------------------------------------ streaks and badges */

const WEEK = 7 * 86_400_000;
/** Monday-based week number since the epoch, in UTC. */
export const weekIndex = (date: Date | string | number) => Math.floor((new Date(date).getTime() - 4 * 86_400_000) / WEEK);

/**
 * Consecutive active weeks, counting back from this week or last. One missed week in any
 * four is forgiven (a "streak freeze"): it does not add to the count, but it does not end the streak.
 */
export function streakInfo(dates: (Date | string)[], now = Date.now()) {
  const weeks = new Set(dates.map(weekIndex));
  let week = weekIndex(now);
  if (!weeks.has(week)) week -= 1;
  let streak = 0, freezes = 0, lastFreeze = Infinity;
  while (true) {
    if (weeks.has(week)) streak += 1;
    // A gap is bridged only if there was activity on both sides and no other freeze in the four weeks after it.
    else if (streak > 0 && weeks.has(week - 1) && lastFreeze - week >= 4) { freezes += 1; lastFreeze = week; }
    else break;
    week -= 1;
  }
  const current = weekIndex(now);
  return { streak, freezes, activeThisWeek: weeks.has(current), freezeAvailable: lastFreeze - current >= 4 };
}

export const weeklyStreak = (dates: (Date | string)[], now = Date.now()) => streakInfo(dates, now).streak;

export type Badge = { key: string; label: string; detail: string };

export function badgesFor(facts: { verified: number; streak: number; modulesComplete: string[]; attended: number; sessionsHeld: number; rank: number | null; cohortSize: number; reviewsDone: number }) {
  const badges: Badge[] = [];
  if (facts.verified >= 1) badges.push({ key: "first", label: "First verified", detail: "Had a solution approved" });
  for (const n of [5, 10, 25, 50]) if (facts.verified >= n) badges.push({ key: `solved-${n}`, label: `${n} verified`, detail: `${n} approved solutions` });
  for (const name of facts.modulesComplete) badges.push({ key: `module-${name}`, label: `${name} complete`, detail: "Finished every required problem in the module" });
  if (facts.streak >= 2) badges.push({ key: "streak", label: `${facts.streak}-week streak`, detail: "Submitted work every week" });
  if (facts.sessionsHeld >= 3 && facts.attended === facts.sessionsHeld) badges.push({ key: "attendance", label: "Always there", detail: "Attended every session so far" });
  if (facts.rank === 1 && facts.cohortSize > 1 && facts.verified > 0) badges.push({ key: "top", label: "Top of the cohort", detail: "Leading the leaderboard" });
  if (facts.reviewsDone >= 3) badges.push({ key: "reviewer", label: "Helpful reviewer", detail: "Reviewed three classmates' solutions" });
  return badges;
}

/* --------------------------------------------------------- student progress */

/** Everything shown on a student's progress page. */
export async function studentProgress(institutionId: string, studentId: string) {
  await connectDb();
  const student = await User.findOne({ _id: studentId, institutionId, role: "STUDENT" }).populate("cohortId", "name").lean();
  if (!student) return null;
  const cohortId = student.cohortId?._id ? String(student.cohortId._id) : null;
  const [dailySolves, posts, modules, submissions, sessions, board, reviewsDone] = await Promise.all([
    DailySolve.find({ studentId }).select("createdAt").lean(),
    Post.countDocuments({ authorId: studentId }),
    eligibility(studentId, institutionId),
    Submission.find({ institutionId, studentId }).populate("assignmentId", "title problems._id problems.title").sort({ updatedAt: -1 }).lean(),
    cohortId ? Session.find({ institutionId, cohortId, endsAt: { $lt: new Date() }, status: { $ne: "CANCELLED" } }).select("title startsAt").sort({ startsAt: -1 }).lean() : [],
    cohortId ? leaderboard(institutionId, cohortId) : [],
    PeerReview.countDocuments({ reviewerId: studentId, status: "DONE" }),
  ]);
  const records = await Attendance.find({ studentId, sessionId: { $in: sessions.map((s: { _id: unknown }) => s._id) } }).select("sessionId status source").lean();
  const bySession = new Map(records.map((r: { sessionId: unknown; status: string }) => [String(r.sessionId), r.status]));
  const attendance = sessions.map((s: { _id: unknown; title: string; startsAt: Date }) => ({ id: String(s._id), title: s.title, startsAt: new Date(s.startsAt).toISOString(), status: (bySession.get(String(s._id)) as string | undefined) ?? "ABSENT" }));
  const attended = attendance.filter((a: { status: string }) => a.status === "PRESENT" || a.status === "LATE").length;
  const counted = attendance.filter((a: { status: string }) => a.status !== "EXCUSED").length;
  const row = board.find(r => r.id === studentId);
  // Submitting work or solving the daily problem both count as activity for the week.
  const streakState = streakInfo([...submissions.flatMap((s: { versions?: { submittedAt: Date }[] }) => (s.versions ?? []).map(v => v.submittedAt)), ...dailySolves.map((d: { createdAt: Date }) => d.createdAt)]);
  const streak = streakState.streak;
  const levelNames = (await courseFor(institutionId, (await User.findById(studentId).select("cohortId").lean())?.cohortId)).levelNames;
  const xp = xpFor({ points: row?.points ?? 0, attended, reviewsDone, dailySolves: dailySolves.length, posts, streak });
  const marks = submissions
    .filter((s: { evaluation?: { evaluatedAt?: Date; marks?: number } }) => s.evaluation?.evaluatedAt && typeof s.evaluation.marks === "number")
    .map((s: { evaluation: { evaluatedAt: Date; marks: number }; assignmentId?: { problems?: { _id: unknown; title?: string }[] }; problemId: unknown }) => ({
      at: new Date(s.evaluation.evaluatedAt).toISOString(), marks: s.evaluation.marks,
      title: s.assignmentId?.problems?.find(p => String(p._id) === String(s.problemId))?.title ?? "Problem",
    }))
    .sort((a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at));
  const badges = badgesFor({
    verified: row?.verified ?? 0, streak, modulesComplete: modules.filter((m: { complete: boolean }) => m.complete).map((m: { name: string }) => m.name),
    attended, sessionsHeld: counted, rank: row?.rank ?? null, cohortSize: board.length, reviewsDone,
  });
  return {
    student: { id: studentId, name: student.name as string, email: student.email as string, cohort: (student.cohortId?.name as string | undefined) ?? null, status: student.status as string, leetcode: student.leetcode, leetcodeUsername: student.leetcodeUsername as string | undefined },
    summary: { attended, sessionsHeld: counted, attendanceRate: counted ? attended / counted : null, verified: row?.verified ?? 0, points: row?.points ?? 0, rank: row?.rank ?? null, cohortSize: board.length, streak, streakState, xp, level: levelFor(xp, levelNames), dailySolves: dailySolves.length },
    badges, modules, attendance, marks,
    submissions: submissions.map((s: { _id: unknown; status: string; late?: boolean; updatedAt: Date; versions?: unknown[]; evaluation?: { marks?: number; comments?: string }; assignmentId?: { title?: string; problems?: { _id: unknown; title?: string }[] }; problemId: unknown }) => ({
      id: String(s._id), status: s.status, late: Boolean(s.late), versions: s.versions?.length ?? 0, marks: s.evaluation?.marks, feedback: s.evaluation?.comments,
      assignment: s.assignmentId?.title ?? "Assignment", problem: s.assignmentId?.problems?.find(p => String(p._id) === String(s.problemId))?.title ?? "Problem", updatedAt: new Date(s.updatedAt).toISOString(),
    })),
  };
}

/** Weekly streaks for a whole cohort, for the leaderboard. */
export async function cohortStreaks(institutionId: string, cohortId: string) {
  await connectDb();
  const submissions = await Submission.find({ institutionId, cohortId }).select("studentId versions.submittedAt").lean();
  const dates = new Map<string, Date[]>();
  for (const s of submissions) dates.set(String(s.studentId), [...(dates.get(String(s.studentId)) ?? []), ...(s.versions ?? []).map((v: { submittedAt: Date }) => v.submittedAt)]);
  for (const d of await DailySolve.find({ cohortId }).select("studentId createdAt").lean()) dates.set(String(d.studentId), [...(dates.get(String(d.studentId)) ?? []), d.createdAt]);
  return new Map([...dates].map(([id, list]) => [id, weeklyStreak(list)]));
}
