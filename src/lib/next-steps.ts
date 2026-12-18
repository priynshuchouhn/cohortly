import { connectDb } from "./db";
import { Absence, Assignment, Attendance, Cohort, Module, PeerReview, Practice, Session, Submission, User, Quiz, QuizAttempt, Revision } from "./models";
import type { SessionUser } from "./auth";
import { REVIEWABLE, attendanceState, staffCohortIds, submissionScope, submissionWindow } from "./services";
import { getSettings } from "./settings";
import { attentionCount } from "./insights";

export type Step = { key: string; icon: "checkin" | "fix" | "review" | "solve" | "attendance" | "absence" | "setup"; title: string; detail: string; href: string; action: string; urgent?: boolean };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const dueText = (deadline: Date | null) => {
  if (!deadline) return "No deadline";
  const hours = (deadline.getTime() - Date.now()) / 3_600_000;
  if (hours < 0) return "Past the deadline, still accepted as late";
  if (hours < 24) return `Due in ${Math.max(1, Math.round(hours))} ${Math.round(hours) <= 1 ? "hour" : "hours"}`;
  return `Due in ${plural(Math.round(hours / 24), "day")}`;
};

/** The few things this person should do next, most pressing first. Shown at the top of their home page. */
export async function nextSteps(user: SessionUser): Promise<Step[]> {
  await connectDb();
  const settings = await getSettings(user.institutionId);
  const steps: Step[] = [];
  const now = new Date();
  // Sessions that could be open for attendance right now.
  const around = { startsAt: { $lte: new Date(now.getTime() + settings.attendanceOpensBeforeMinutes * 60_000) }, endsAt: { $gte: now }, status: "SCHEDULED" };
  const isOpen = (s: { startsAt: Date; endsAt: Date }) => ["ON_TIME", "LATE"].includes(attendanceState(s, now.getTime(), settings));

  if (user.role === "STUDENT") {
    if (!user.cohortId) return [];
    const scope = { institutionId: user.institutionId, cohortId: user.cohortId };
    const [live, mine, reviews, assignments] = await Promise.all([
      Session.find({ ...scope, ...around }).select("title startsAt endsAt location").lean(),
      Submission.find({ institutionId: user.institutionId, studentId: user.id }).select("status assignmentId problemId").populate("assignmentId", "title problems._id problems.title").lean(),
      PeerReview.find({ reviewerId: user.id, status: "PENDING" }).select("submissionId").populate("assignmentId", "title").lean(),
      Assignment.find(scope).select("title deadline extensions problems._id moduleId").lean(),
    ]);
    for (const s of live.filter(isOpen)) {
      if (await Attendance.exists({ sessionId: s._id, studentId: user.id })) continue;
      steps.push({ key: `checkin-${s._id}`, icon: "checkin", urgent: true, title: `Check in to ${s.title}`, detail: `Happening now${s.location ? ` in ${s.location}` : ""}. Scan the code your instructor is showing.`, href: "/attend", action: "Check in" });
    }
    for (const s of mine.filter((m: { status: string }) => m.status === "CHANGES_REQUESTED")) {
      const problem = s.assignmentId?.problems?.find((p: { _id: unknown }) => String(p._id) === String(s.problemId))?.title ?? "your solution";
      steps.push({ key: `fix-${s._id}`, icon: "fix", urgent: true, title: `Revise ${problem}`, detail: "Your instructor asked for changes. Read the feedback and submit a new version.", href: `/submissions/${s._id}`, action: "See feedback" });
    }
    for (const r of reviews) {
      steps.push({ key: `review-${r._id}`, icon: "review", title: "Review a classmate's solution", detail: `${r.assignmentId?.title ?? "Assignment"} · your review is anonymous`, href: `/submissions/${r.submissionId}`, action: "Review" });
    }
    const done = new Set(mine.map((m: { assignmentId?: { _id: unknown }; problemId: unknown }) => `${m.assignmentId?._id}:${m.problemId}`));
    const open = assignments
      .map((a: { _id: unknown; title: string; deadline?: Date; extensions?: { studentId: unknown; deadline?: Date }[]; problems?: { _id: unknown }[] }) => ({ a, window: submissionWindow(a, user.id, settings.lateSubmissionDays), left: (a.problems ?? []).filter(p => !done.has(`${a._id}:${p._id}`)).length }))
      .filter((x: { window: { open: boolean }; left: number }) => x.window.open && x.left > 0)
      .sort((x: { window: { deadline: Date | null } }, y: { window: { deadline: Date | null } }) => (x.window.deadline?.getTime() ?? Infinity) - (y.window.deadline?.getTime() ?? Infinity));
    for (const { a, window, left } of open.slice(0, 2)) {
      const soon = Boolean(window.deadline && window.deadline.getTime() - now.getTime() < 48 * 3_600_000);
      steps.push({ key: `solve-${a._id}`, icon: "solve", urgent: soon, title: `${a.title}: ${plural(left, "problem")} to solve`, detail: dueText(window.deadline), href: "/assignments", action: "Open" });
    }
    const revise = await Revision.countDocuments({ studentId: user.id, doneAt: { $exists: false }, dueAt: { $lte: new Date() } });
    if (revise) steps.push({ key: "revise", icon: "solve", title: `${plural(revise, "problem")} to revise from memory`, detail: "You solved these a while ago. Solving them again now is what makes them stick.", href: "/revision", action: "Revise" });
    const quizzes = await Quiz.find({ institutionId: user.institutionId, cohortId: user.cohortId, status: "PUBLISHED", $or: [{ closesAt: null }, { closesAt: { $gt: new Date() } }] }).select("title timeLimitMinutes questions._id").lean();
    const taken = new Set((await QuizAttempt.find({ studentId: user.id, quizId: { $in: quizzes.map((q: { _id: unknown }) => q._id) }, submittedAt: { $exists: true } }).distinct("quizId")).map(String));
    for (const q of quizzes as { _id: unknown; title: string; timeLimitMinutes?: number; questions: unknown[] }[]) {
      if (!taken.has(String(q._id))) steps.push({ key: `quiz-${q._id}`, icon: "solve", title: `Take the quiz: ${q.title}`, detail: `${plural(q.questions.length, "question")}${q.timeLimitMinutes ? ` · ${q.timeLimitMinutes} minutes` : ""}`, href: `/quizzes/${q._id}`, action: "Start" });
    }
    return steps.slice(0, 5);
  }

  const cohortIds = await staffCohortIds(user);
  const institution = { institutionId: user.institutionId };
  const sessionQuery = { ...institution, ...(user.role === "INSTRUCTOR" ? { instructorId: user.id } : {}) };
  const [live, waiting, managed] = await Promise.all([
    Session.find({ ...sessionQuery, ...around }).select("title startsAt endsAt location").lean(),
    Submission.countDocuments({ ...(await submissionScope(user)), status: { $in: REVIEWABLE } }),
    Session.find({ ...sessionQuery, status: "SCHEDULED", endsAt: { $gte: now } }).select("title").lean(),
  ]);
  for (const s of live.filter(isOpen)) {
    steps.push({ key: `attendance-${s._id}`, icon: "attendance", urgent: true, title: `Take attendance for ${s.title}`, detail: `Happening now${s.location ? ` in ${s.location}` : ""}. Show the code for students to scan.`, href: `/attendance/${s._id}`, action: "Show code" });
  }
  const doubts = await (await import("./doubts")).openDoubtCount(user);
  if (doubts > 0) steps.push({ key: "doubts", icon: "review", title: `${plural(doubts, "doubt")} waiting for an answer`, detail: "Students asked and nobody on staff has replied yet.", href: "/doubts", action: "Answer" });
  if (waiting > 0) steps.push({ key: "review", icon: "review", title: `${plural(waiting, "submission")} waiting for your review`, detail: "Students are blocked until their work is evaluated.", href: "/submissions?status=waiting", action: "Start reviewing" });
  const requests = await Absence.find({ sessionId: { $in: managed.map((s: { _id: unknown }) => s._id) }, status: "PENDING" }).select("sessionId").lean();
  const bySession = new Map<string, number>();
  for (const r of requests) bySession.set(String(r.sessionId), (bySession.get(String(r.sessionId)) ?? 0) + 1);
  for (const [sessionId, count] of bySession) {
    const title = managed.find((s: { _id: unknown }) => String(s._id) === sessionId)?.title ?? "a session";
    steps.push({ key: `absence-${sessionId}`, icon: "absence", title: `${plural(count, "absence request")} for ${title}`, detail: "Approve or decline before the session starts.", href: `/attendance/${sessionId}`, action: "Decide" });
  }

  const attention = await attentionCount(user);
  if (attention.total > 0) steps.push({ key: "attention", icon: "absence", urgent: attention.high > 0, title: `${plural(attention.total, "student")} ${attention.total === 1 ? "needs" : "need"} attention`, detail: "Falling attendance, missed deadlines or no recent activity. See who and why.", href: `/analytics?cohort=${attention.cohortId}#attention`, action: "See who" });

  // A new workspace needs setting up in a particular order; say which step is next.
  if (!(await Practice.exists(institution))) steps.push({ key: "setup-daily", icon: "setup", title: "Add daily practice problems", detail: "Students get one a day from the pool you build. Five or more keeps it fresh.", href: "/curriculum", action: "Add problems" });
  if (user.role === "ADMIN") {
    const [cohorts, modules, students] = await Promise.all([Cohort.countDocuments(institution), Module.countDocuments(institution), User.countDocuments({ ...institution, role: "STUDENT" })]);
    if (!cohorts) steps.push({ key: "setup-cohort", icon: "setup", title: "Create your first cohort", detail: "A cohort is a group of students who learn together.", href: "/cohorts", action: "Create cohort" });
    else if (!students) steps.push({ key: "setup-people", icon: "setup", title: "Add your students", detail: "Add them one by one or import a CSV file.", href: "/students", action: "Add people" });
    if (!modules) steps.push({ key: "setup-modules", icon: "setup", title: "Build the curriculum", detail: "Modules are the topics students work through in order.", href: "/curriculum", action: "Add modules" });
  } else if (cohortIds && cohortIds.length === 0) {
    steps.push({ key: "setup-none", icon: "setup", title: "You are not assigned to a cohort yet", detail: "Ask an administrator to add you to one so you can schedule sessions and set work.", href: "/settings", action: "Settings" });
  }
  return steps.slice(0, 6);
}
