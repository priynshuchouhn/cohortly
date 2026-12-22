import { z } from "zod";
import { connectDb } from "./db";
import { courseFor } from "./courses";
import { HttpError } from "./http";
import { Assignment, Attendance, Cohort, Module, Quiz, QuizAttempt, Session, Submission, User } from "./models";
import { cohortReport, leaderboard } from "./reports";

/**
 * What an outside system (an ERP) may read with an API key. Everything here is read-only,
 * limited to the key's institution, and returns plain fields with ISO dates.
 */

const id = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier");
const date = z.string().refine(v => !Number.isNaN(Date.parse(v)), "Use an ISO date such as 2027-01-31").transform(v => new Date(v));
const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(500).default(100) };

const read = <T extends z.ZodRawShape>(shape: T, params: URLSearchParams) => z.object(shape).parse(Object.fromEntries(params));
const iso = (d?: Date | string | null) => (d ? new Date(d).toISOString() : null);
const page = <T>(data: T[], total: number, p: { page: number; limit: number }) => ({ data, page: p.page, limit: p.limit, total, hasMore: p.page * p.limit < total });
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const ENDPOINTS = [
  { path: "/api/v1/cohorts", about: "Cohorts with dates, status and student count", filters: "status" },
  { path: "/api/v1/students", about: "Students with email, cohort and account status", filters: "cohortId, status, updatedSince" },
  { path: "/api/v1/attendance", about: "One row per student per session", filters: "cohortId, studentId, from, to" },
  { path: "/api/v1/submissions", about: "Assignment work with status, marks and points", filters: "cohortId, studentId, status, updatedSince" },
  { path: "/api/v1/quiz-attempts", about: "Quiz scores", filters: "cohortId, studentId" },
  { path: "/api/v1/progress", about: "Per-student summary: attendance rate, solved problems, points, rank, modules completed", filters: "cohortId (required)" },
];

export async function erpCohorts(institutionId: string, params: URLSearchParams) {
  const q = read({ ...paging, status: z.enum(["ACTIVE", "UPCOMING", "COMPLETED"]).optional() }, params);
  await connectDb();
  const filter: Doc = { institutionId, ...(q.status ? { status: q.status } : {}) };
  const [rows, total, counts] = await Promise.all([
    Cohort.find(filter).select("name code status startDate endDate courseId updatedAt").sort({ startDate: 1, _id: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean() as Promise<Doc[]>,
    Cohort.countDocuments(filter),
    User.aggregate([{ $match: { role: "STUDENT", status: "ACTIVE", cohortId: { $ne: null } } }, { $group: { _id: "$cohortId", n: { $sum: 1 } } }]) as Promise<{ _id: unknown; n: number }[]>,
  ]);
  const students = new Map(counts.map(c => [String(c._id), c.n]));
  return page(rows.map(c => ({ id: String(c._id), name: c.name, code: c.code, status: c.status, startDate: iso(c.startDate), endDate: iso(c.endDate), courseId: c.courseId ? String(c.courseId) : null, activeStudents: students.get(String(c._id)) ?? 0, updatedAt: iso(c.updatedAt) })), total, q);
}

export async function erpStudents(institutionId: string, params: URLSearchParams) {
  const q = read({ ...paging, cohortId: id.optional(), status: z.enum(["ACTIVE", "INVITED", "INACTIVE"]).optional(), updatedSince: date.optional() }, params);
  await connectDb();
  const filter: Doc = { institutionId, role: "STUDENT", ...(q.cohortId ? { cohortId: q.cohortId } : {}), ...(q.status ? { status: q.status } : {}), ...(q.updatedSince ? { updatedAt: { $gte: q.updatedSince } } : {}) };
  const [rows, total] = await Promise.all([
    User.find(filter).select("name email status cohortId enrollmentDate createdAt updatedAt").populate("cohortId", "name code").sort({ name: 1, _id: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean() as Promise<Doc[]>,
    User.countDocuments(filter),
  ]);
  return page(rows.map(s => ({ id: String(s._id), name: s.name, email: s.email, status: s.status, cohortId: s.cohortId ? String(s.cohortId._id) : null, cohortName: s.cohortId?.name ?? null, cohortCode: s.cohortId?.code ?? null, joinedAt: iso(s.enrollmentDate ?? s.createdAt), updatedAt: iso(s.updatedAt) })), total, q);
}

export async function erpAttendance(institutionId: string, params: URLSearchParams) {
  const q = read({ ...paging, cohortId: id.optional(), studentId: id.optional(), from: date.optional(), to: date.optional() }, params);
  await connectDb();
  // Attendance rows carry no institution of their own, so they are reached through its sessions.
  const when = q.from || q.to ? { startsAt: { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) } } : {};
  const sessions = await Session.find({ institutionId, ...(q.cohortId ? { cohortId: q.cohortId } : {}), ...when }).select("title startsAt cohortId").lean() as Doc[];
  const byId = new Map(sessions.map(s => [String(s._id), s]));
  const filter: Doc = { sessionId: { $in: sessions.map(s => s._id) }, ...(q.studentId ? { studentId: q.studentId } : {}) };
  const [rows, total] = await Promise.all([
    Attendance.find(filter).select("sessionId studentId status source markedAt").sort({ markedAt: 1, _id: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean() as Promise<Doc[]>,
    Attendance.countDocuments(filter),
  ]);
  return page(rows.map(r => { const s = byId.get(String(r.sessionId)); return { id: String(r._id), studentId: String(r.studentId), sessionId: String(r.sessionId), sessionTitle: s?.title ?? null, sessionStartsAt: iso(s?.startsAt), cohortId: s ? String(s.cohortId) : null, status: r.status, source: r.source, markedAt: iso(r.markedAt) }; }), total, q);
}

const STATUSES = ["SUBMITTED", "AWAITING_PEER_REVIEW", "AWAITING_INSTRUCTOR_REVIEW", "APPROVED", "CHANGES_REQUESTED", "REJECTED", "RESUBMITTED"] as const;

export async function erpSubmissions(institutionId: string, params: URLSearchParams) {
  const q = read({ ...paging, cohortId: id.optional(), studentId: id.optional(), status: z.enum(STATUSES).optional(), updatedSince: date.optional() }, params);
  await connectDb();
  const filter: Doc = { institutionId, ...(q.cohortId ? { cohortId: q.cohortId } : {}), ...(q.studentId ? { studentId: q.studentId } : {}), ...(q.status ? { status: q.status } : {}), ...(q.updatedSince ? { updatedAt: { $gte: q.updatedSince } } : {}) };
  const [rows, total] = await Promise.all([
    Submission.find(filter).select("cohortId assignmentId problemId studentId status late evaluation.marks evaluation.evaluatedAt versions.submittedAt createdAt updatedAt").sort({ updatedAt: 1, _id: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean() as Promise<Doc[]>,
    Submission.countDocuments(filter),
  ]);
  const assignments = await Assignment.find({ institutionId, _id: { $in: [...new Set(rows.map(r => String(r.assignmentId)))] } }).select("title problems._id problems.title problems.points").lean() as Doc[];
  const byId = new Map(assignments.map(a => [String(a._id), a]));
  return page(rows.map(r => {
    const a = byId.get(String(r.assignmentId));
    const p = a?.problems?.find((x: Doc) => String(x._id) === String(r.problemId));
    return {
      id: String(r._id), studentId: String(r.studentId), cohortId: String(r.cohortId), assignmentId: String(r.assignmentId), assignmentTitle: a?.title ?? null,
      problemId: String(r.problemId), problemTitle: p?.title ?? null, maxPoints: p?.points ?? 0, status: r.status, late: Boolean(r.late), marks: r.evaluation?.marks ?? null,
      attempts: r.versions?.length ?? 0, firstSubmittedAt: iso(r.versions?.[0]?.submittedAt ?? r.createdAt), evaluatedAt: iso(r.evaluation?.evaluatedAt), updatedAt: iso(r.updatedAt),
    };
  }), total, q);
}

export async function erpQuizAttempts(institutionId: string, params: URLSearchParams) {
  const q = read({ ...paging, cohortId: id.optional(), studentId: id.optional() }, params);
  await connectDb();
  // Only finished attempts have a score worth reporting.
  const filter: Doc = { institutionId, submittedAt: { $ne: null }, ...(q.cohortId ? { cohortId: q.cohortId } : {}), ...(q.studentId ? { studentId: q.studentId } : {}) };
  const [rows, total] = await Promise.all([
    QuizAttempt.find(filter).select("quizId studentId cohortId score total submittedAt").sort({ submittedAt: 1, _id: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean() as Promise<Doc[]>,
    QuizAttempt.countDocuments(filter),
  ]);
  const quizzes = await Quiz.find({ institutionId, _id: { $in: [...new Set(rows.map(r => String(r.quizId)))] } }).select("title").lean() as Doc[];
  const titles = new Map(quizzes.map(z => [String(z._id), z.title]));
  return page(rows.map(r => ({ id: String(r._id), studentId: String(r.studentId), cohortId: String(r.cohortId), quizId: String(r.quizId), quizTitle: titles.get(String(r.quizId)) ?? null, score: r.score ?? 0, total: r.total ?? 0, submittedAt: iso(r.submittedAt) })), total, q);
}

/** One summary row per active student of a cohort. */
export async function erpProgress(institutionId: string, params: URLSearchParams) {
  const q = read({ cohortId: id }, params);
  await connectDb();
  const cohort = await Cohort.findOne({ _id: q.cohortId, institutionId }).select("name").lean() as Doc | null;
  if (!cohort) throw new HttpError(404, "Cohort not found");
  const [report, board, course] = await Promise.all([cohortReport(institutionId, q.cohortId), leaderboard(institutionId, q.cohortId), courseFor(institutionId, q.cohortId)]);
  const modules = await Module.find({ institutionId, courseId: course._id, status: "PUBLISHED" }).select("minimumVerified").lean() as Doc[];
  // A module counts as completed once the student has enough approved problems in it.
  const moduleOf = new Map<string, string>();
  for (const a of await Assignment.find({ institutionId, cohortId: q.cohortId }).select("moduleId").lean() as Doc[]) moduleOf.set(String(a._id), String(a.moduleId));
  const solved = new Map<string, Set<string>>();
  for (const s of report.submissions as Doc[]) {
    if (s.status !== "APPROVED") continue;
    const key = `${s.studentId}:${moduleOf.get(String(s.assignmentId))}`;
    solved.set(key, (solved.get(key) ?? new Set()).add(String(s.problemId)));
  }
  const rank = new Map(board.map(r => [r.id, r.rank]));
  const data = report.students.map(s => ({
    studentId: s.id, name: s.name, email: s.email, cohortId: q.cohortId, cohortName: cohort.name,
    sessionsHeld: s.sessionsHeld, sessionsAttended: s.attended, sessionsLate: s.late, attendancePercent: s.attendanceRate === null ? null : Math.round(s.attendanceRate * 100),
    problemsApproved: s.verified, points: s.points, rank: rank.get(s.id) ?? null, awaitingReview: s.waiting, needsChanges: s.needsChanges,
    modulesCompleted: modules.filter(m => (solved.get(`${s.id}:${m._id}`)?.size ?? 0) >= Math.max(1, m.minimumVerified ?? 1)).length, modulesTotal: modules.length,
    atRisk: s.atRisk, riskReasons: s.reasons,
  }));
  return { data, total: data.length };
}
