import { connectDb } from "./db";
import { Assignment, Attendance, Cohort, DailySolve, Module, Session, Submission, User, HintUse, QuizAttempt } from "./models";
import { ENGAGEMENT_POINTS, engagementTrend, timingBucket, timingProfile, type Timing, type Trend } from "./behaviour";
import { cohortPulse } from "./pulse";
import type { SessionUser } from "./auth";
import { effectiveDeadline, staffCohortIds } from "./services";
import { courseFor, rubricFor } from "./courses";

const DAY = 86_400_000;
const ATTENDED = ["PRESENT", "LATE"];
const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/* ------------------------------------------------------------------- risk */

export type RiskFacts = {
  /** Activity over the last two weeks is well below the two weeks before. */
  trendDown?: boolean;
  /** Said 1 or 2 out of 5 for confidence in a weekly check-in this week or last. */
  lowConfidence?: boolean;
  /** Past sessions oldest first: whether the student was there. Excused absences are left out. */
  sessions: boolean[];
  /** Problems whose deadline has passed, and how many of those the student never submitted. */
  dueProblems: number; missedProblems: number;
  /** Days since the student last submitted, checked in or solved a daily problem; null if never. */
  daysInactive: number | null;
  /** Solutions sent back that the student has not resubmitted. */
  openChanges: number;
  lateSubmissions: number;
  /** Marks out of 100, oldest first. */
  marks: number[];
};
export type RiskLevel = "high" | "watch" | "ok";
export type Risk = { level: RiskLevel; score: number; reasons: string[] };

/**
 * Whether a student needs attention, and why. Every point of the score comes with a reason a
 * teacher can read, so the flag is a prompt to talk to the student and never a bare number.
 */
export function riskFor(f: RiskFacts): Risk {
  let score = 0;
  const reasons: string[] = [];
  const add = (points: number, reason: string) => { score += points; reasons.push(reason); };

  const recent = f.sessions.slice(-3);
  const missedRecent = recent.filter(present => !present).length;
  const rate = f.sessions.length ? f.sessions.filter(Boolean).length / f.sessions.length : null;
  if (recent.length >= 2 && missedRecent >= 2) add(30, `missed ${missedRecent} of the last ${recent.length} sessions`);
  else if (rate !== null && rate < 0.6) add(25, `attendance at ${Math.round(rate * 100)}%`);
  else if (rate !== null && rate < 0.75) add(10, `attendance at ${Math.round(rate * 100)}%`);

  if (f.missedProblems > 0) {
    const share = f.missedProblems / Math.max(1, f.dueProblems);
    add(share >= 0.5 ? 30 : 15, `${f.missedProblems} of ${f.dueProblems} due ${f.dueProblems === 1 ? "problem" : "problems"} not submitted`);
  }

  const started = f.sessions.length > 0 || f.dueProblems > 0;
  if (f.daysInactive === null) { if (started) add(25, "no activity yet"); }
  else if (f.daysInactive >= 14) add(25, `no activity for ${f.daysInactive} days`);
  else if (f.daysInactive >= 7) add(15, `no activity for ${f.daysInactive} days`);

  if (f.openChanges >= 2) add(10, `${f.openChanges} solutions sent back and not resubmitted`);

  if (f.marks.length >= 3) {
    const latest = average(f.marks.slice(-2))!, earlier = average(f.marks.slice(0, -2))!;
    if (earlier - latest >= 15) add(10, `marks down from ${Math.round(earlier)} to ${Math.round(latest)}`);
  }
  if (f.lateSubmissions >= 2) add(5, `${f.lateSubmissions} late submissions`);
  if (f.trendDown) add(10, "activity has dropped over the last two weeks");
  if (f.lowConfidence) add(10, "reported low confidence in the weekly check-in");

  return { level: score >= 50 ? "high" : score >= 25 ? "watch" : "ok", score, reasons };
}

/* ---------------------------------------------------------------- mastery */

export type MasteryLevel = "empty" | "none" | "attempted" | "progress" | "complete";
export type MasteryCell = { moduleId: string; assigned: number; attempted: number; approved: number; needsChanges: number; averageMarks: number | null; level: MasteryLevel };

/** How far a student is through one module's assigned problems. */
export function masteryLevel(c: { assigned: number; attempted: number; approved: number }, target: number): MasteryLevel {
  if (c.assigned === 0) return "empty";
  if (c.approved >= Math.min(target, c.assigned)) return "complete";
  if (c.approved > 0) return "progress";
  return c.attempted > 0 ? "attempted" : "none";
}

/* ----------------------------------------------------------------- rubric */

export type Criterion = { key: string; label: string };
type Score = { key: string; label?: string; score: number; max: number };

/** Average share of the available marks earned on each rubric criterion, 0 to 1. */
export function rubricAverages(evaluations: Score[][]) {
  const totals = new Map<string, { earned: number; possible: number; count: number }>();
  for (const scores of evaluations) {
    for (const s of scores) {
      if (!s.max || typeof s.score !== "number") continue;
      const t = totals.get(s.key) ?? { earned: 0, possible: 0, count: 0 };
      totals.set(s.key, { earned: t.earned + s.score, possible: t.possible + s.max, count: t.count + 1 });
    }
  }
  return Object.fromEntries([...totals].map(([key, t]) => [key, { share: t.earned / t.possible, count: t.count }])) as Record<string, { share: number; count: number }>;
}

/** The criterion a student does worst on, when it is clearly behind their best. */
export function weakest(shares: Record<string, { share: number }>) {
  const entries = Object.entries(shares);
  if (entries.length < 2) return null;
  const sorted = entries.sort((a, b) => a[1].share - b[1].share);
  return sorted[sorted.length - 1][1].share - sorted[0][1].share >= 0.1 ? sorted[0][0] : null;
}

/** When a student joined their cohort: the date an admin recorded, or when the account was created. */
export const joinedAt = (student: { enrollmentDate?: Date | string | null; createdAt?: Date | string | null }) => new Date(student.enrollmentDate ?? student.createdAt ?? 0).getTime();

/* ------------------------------------------------------------ one cohort */

export type StudentInsight = {
  id: string; name: string; email: string; risk: Risk; facts: RiskFacts;
  mastery: MasteryCell[]; rubric: Record<string, { share: number; count: number }>; weakest: string | null; evaluated: number;
  behaviour: Behaviour;
};
/** How a student works, as opposed to how well: when they submit, how much help they take, and which way their activity is heading. */
export type Behaviour = {
  timing: Timing; trend: Trend; hints: number; attemptsPerProblem: number | null;
  /** Times they said they were sure and were wrong: work sent back, or a quiz question missed. */
  sureButWrong: number;
  pulse: { difficulty: number; confidence: number; note?: string; weeksAgo: number } | null;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- lean documents from loosely typed models */
export async function cohortInsights(institutionId: string, cohortId: string, now = Date.now()) {
  await connectDb();
  const scope = { institutionId, cohortId };
  const course = await courseFor(institutionId, cohortId);
  const [settings, students, modules, assignments, submissions, sessions, solves]: any[] = await Promise.all([
    rubricFor(institutionId, cohortId).then(rubric => ({ rubric })),
    User.find({ ...scope, role: "STUDENT", status: "ACTIVE" }).select("name email enrollmentDate createdAt").sort({ name: 1 }).lean(),
    Module.find({ institutionId, courseId: course._id, status: { $ne: "DRAFT" } }).select("name order minimumVerified").sort({ order: 1 }).lean(),
    Assignment.find(scope).select("moduleId deadline extensions problems._id").lean(),
    Submission.find(scope).select("studentId assignmentId problemId status late evaluation.marks evaluation.rubric evaluation.evaluatedAt versions.submittedAt versions.confidence").lean(),
    Session.find({ ...scope, endsAt: { $lt: new Date(now) }, status: { $ne: "CANCELLED" } }).select("startsAt").sort({ startsAt: 1 }).lean(),
    DailySolve.find({ cohortId }).select("studentId createdAt").lean(),
  ]);
  const [attempts, hintUses, pulse] = await Promise.all([
    QuizAttempt.find({ institutionId, cohortId, submittedAt: { $exists: true } }).select("studentId quizId submittedAt answers confidence").populate("quizId", "questions.answer").lean(),
    HintUse.find({ institutionId, assignmentId: { $in: (assignments as any[]).map(a => a._id) } }).select("studentId count").lean(),
    cohortPulse(institutionId, cohortId, now),
  ]);
  const records: any[] = sessions.length ? await Attendance.find({ sessionId: { $in: sessions.map((s: any) => s._id) } }).select("sessionId studentId status markedAt").lean() : [];
  const moduleOf = new Map<string, string>(assignments.map((a: any) => [String(a._id), String(a.moduleId)]));

  // Criteria in the institution's order, followed by any older ones still found on evaluations.
  const criteria: Criterion[] = settings.rubric.map((c: Criterion) => ({ key: c.key, label: c.label }));
  for (const s of submissions as any[]) for (const r of s.evaluation?.rubric ?? []) if (!criteria.some(c => c.key === r.key)) criteria.push({ key: r.key, label: r.label ?? r.key });

  const rows: StudentInsight[] = (students as any[]).map(student => {
    const id = String(student._id);
    const subs = (submissions as any[]).filter(s => String(s.studentId) === id);
    const mine = records.filter(r => String(r.studentId) === id);
    const statusAt = new Map<string, string>(mine.map(r => [String(r.sessionId), r.status]));
    // Sessions and deadlines from before the student joined are not held against them.
    const joined = joinedAt(student);
    const attendance = (sessions as any[]).filter(s => new Date(s.startsAt).getTime() >= joined && statusAt.get(String(s._id)) !== "EXCUSED").map(s => ATTENDED.includes(statusAt.get(String(s._id)) ?? ""));

    let dueProblems = 0, missedProblems = 0;
    const submitted = new Set(subs.map(s => `${s.assignmentId}:${s.problemId}`));
    for (const a of assignments as any[]) {
      const deadline = effectiveDeadline(a, id);
      if (!deadline || deadline.getTime() >= now || deadline.getTime() < joined) continue;
      for (const p of a.problems ?? []) { dueProblems += 1; if (!submitted.has(`${a._id}:${p._id}`)) missedProblems += 1; }
    }
    const activity = [
      ...subs.flatMap(s => (s.versions ?? []).map((v: any) => new Date(v.submittedAt).getTime())),
      ...mine.filter(r => ATTENDED.includes(r.status)).map(r => new Date(r.markedAt).getTime()),
      ...(solves as any[]).filter(d => String(d.studentId) === id).map(d => new Date(d.createdAt).getTime()),
    ].filter(Number.isFinite);
    const evaluated = subs.filter(s => typeof s.evaluation?.marks === "number").sort((a, b) => new Date(a.evaluation.evaluatedAt ?? 0).getTime() - new Date(b.evaluation.evaluatedAt ?? 0).getTime());
    const facts: RiskFacts = {
      sessions: attendance, dueProblems, missedProblems,
      daysInactive: activity.length ? Math.max(0, Math.floor((now - Math.max(...activity)) / DAY)) : null,
      openChanges: subs.filter(s => s.status === "CHANGES_REQUESTED").length,
      lateSubmissions: subs.filter(s => s.late).length,
      marks: evaluated.map(s => s.evaluation.marks),
    };

    const mastery: MasteryCell[] = (modules as any[]).map(m => {
      const moduleId = String(m._id);
      const assigned = (assignments as any[]).filter(a => String(a.moduleId) === moduleId).reduce((n, a) => n + (a.problems?.length ?? 0), 0);
      const inModule = subs.filter(s => moduleOf.get(String(s.assignmentId)) === moduleId);
      const cell = {
        moduleId, assigned, attempted: inModule.length,
        approved: inModule.filter(s => s.status === "APPROVED").length,
        needsChanges: inModule.filter(s => s.status === "CHANGES_REQUESTED" || s.status === "REJECTED").length,
        averageMarks: average(inModule.filter(s => typeof s.evaluation?.marks === "number").map(s => s.evaluation.marks)),
      };
      return { ...cell, level: masteryLevel(cell, Math.max(1, m.minimumVerified ?? 1)) };
    });

    // Behaviour: when they hand in, how much help they take, and which way their activity is heading.
    const byId = new Map<string, any>((assignments as any[]).map(a => [String(a._id), a]));
    const buckets = subs.flatMap(s => {
      const a = byId.get(String(s.assignmentId));
      const deadline = a ? effectiveDeadline(a, id) : null;
      const first = s.versions?.[0]?.submittedAt;
      return deadline && first ? [timingBucket(first, deadline)] : [];
    });
    const myAttempts = (attempts as any[]).filter(q => String(q.studentId) === id);
    const events = [
      ...subs.flatMap(s => (s.versions ?? []).map((v: any) => ({ at: new Date(v.submittedAt).getTime(), points: ENGAGEMENT_POINTS.submission }))),
      ...mine.filter(r => ATTENDED.includes(r.status)).map(r => ({ at: new Date(r.markedAt).getTime(), points: ENGAGEMENT_POINTS.attended })),
      ...(solves as any[]).filter(d => String(d.studentId) === id).map(d => ({ at: new Date(d.createdAt).getTime(), points: ENGAGEMENT_POINTS.daily })),
      ...myAttempts.map(q => ({ at: new Date(q.submittedAt).getTime(), points: ENGAGEMENT_POINTS.quiz })),
    ];
    const sureWork = subs.filter(s => ["CHANGES_REQUESTED", "REJECTED"].includes(s.status) && s.versions?.at(-1)?.confidence === "SURE").length;
    const sureQuiz = myAttempts.reduce((n, q) => n + (q.quizId?.questions ?? []).filter((x: any, i: number) => q.confidence?.[i] === 2 && q.answers?.[i] !== x.answer).length, 0);
    const felt = pulse.latest.get(id);
    const behaviour: Behaviour = {
      timing: timingProfile(buckets),
      trend: engagementTrend(events, now, 6, joined),
      hints: (hintUses as any[]).filter(h => String(h.studentId) === id).reduce((n, h) => n + (h.count ?? 0), 0),
      attemptsPerProblem: subs.length ? Math.round((subs.reduce((n, s) => n + (s.versions?.length ?? 1), 0) / subs.length) * 10) / 10 : null,
      sureButWrong: sureWork + sureQuiz,
      pulse: felt ? { difficulty: felt.difficulty, confidence: felt.confidence, note: felt.note, weeksAgo: pulse.current - felt.week } : null,
    };
    facts.trendDown = behaviour.trend.direction === "down";
    facts.lowConfidence = Boolean(felt && felt.confidence <= 2 && pulse.current - felt.week <= 1);

    const rubric = rubricAverages(subs.map(s => s.evaluation?.rubric ?? []).filter(r => r.length));
    return { id, name: student.name, email: student.email, risk: riskFor(facts), facts, mastery, rubric, weakest: weakest(rubric), evaluated: evaluated.length, behaviour };
  });

  const cohortRubric = rubricAverages((submissions as any[]).filter(s => rows.some(r => r.id === String(s.studentId))).map(s => s.evaluation?.rubric ?? []).filter((r: any[]) => r.length));
  const moduleRows = (modules as any[]).map((m, i) => {
    const cells = rows.map(r => r.mastery[i]);
    return { id: String(m._id), name: m.name as string, order: m.order as number, assigned: cells[0]?.assigned ?? (assignments as any[]).filter(a => String(a.moduleId) === String(m._id)).reduce((n, a) => n + (a.problems?.length ?? 0), 0), complete: cells.filter(c => c.level === "complete").length, averageMarks: average(cells.map(c => c.averageMarks).filter((v): v is number => v !== null)) };
  });
  const order: Record<RiskLevel, number> = { high: 0, watch: 1, ok: 2 };
  return {
    students: rows, modules: moduleRows, criteria: criteria.filter(c => cohortRubric[c.key]), cohortRubric,
    attention: rows.filter(r => r.risk.level !== "ok").sort((a, b) => order[a.risk.level] - order[b.risk.level] || b.risk.score - a.risk.score),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** How many students across a staff member's active cohorts currently need attention. */
export async function attentionCount(user: SessionUser) {
  await connectDb();
  const ids = await staffCohortIds(user);
  const query: Record<string, unknown> = { institutionId: user.institutionId, status: "ACTIVE" };
  if (ids) query._id = { $in: ids };
  const cohorts: { _id: unknown }[] = await Cohort.find(query).select("_id").limit(8).lean();
  const all = await Promise.all(cohorts.map(c => cohortInsights(user.institutionId, String(c._id))));
  const worst = all.map((insight, i) => ({ cohortId: String(cohorts[i]._id), count: insight.attention.length })).sort((a, b) => b.count - a.count)[0];
  return { high: all.reduce((n, i) => n + i.attention.filter(s => s.risk.level === "high").length, 0), total: all.reduce((n, i) => n + i.attention.length, 0), cohortId: worst?.cohortId };
}
