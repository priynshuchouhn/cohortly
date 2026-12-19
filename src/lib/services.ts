import crypto from "crypto";
import bcrypt from "bcryptjs";
import type { z } from "zod";
import { connectDb } from "./db";
import { Assignment, Attendance, Cohort, Module, Session, Submission, Upload, User } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, notFound } from "./http";
import { derivedKey } from "./secrets";
import { notify } from "./notify";
import { audit } from "./audit";
import { getSettings } from "./settings";
import { courseFor, rubricFor } from "./courses";
import type { inlineCommentSchema } from "./validation";
import type { evaluationSchema, submissionSchema } from "./validation";

type Query = Record<string, unknown>;
/** A query that can never match; used when a user has no scope at all. */
const NOTHING: Query = { _id: { $in: [] } };

/* ------------------------------------------------------------------ scope */

/** Cohorts an instructor teaches. `null` means "every cohort in the institution" (admins). */
export async function staffCohortIds(user: SessionUser): Promise<string[] | null> {
  if (user.role === "ADMIN") return null;
  if (user.role === "STUDENT") return user.cohortId ? [user.cohortId] : [];
  await connectDb();
  const taught = await Cohort.find({ institutionId: user.institutionId, instructorIds: user.id }).distinct("_id");
  const ids = new Set(taught.map(String));
  if (user.cohortId) ids.add(user.cohortId);
  return [...ids];
}

type Teacher = { _id: unknown; name?: string; email?: string };
/**
 * An instructor teaches a cohort when the cohort lists them, or when it is the cohort set on their own account.
 * This adds the second kind to each cohort's instructors, so both show wherever a cohort's instructors are listed.
 */
export async function withAccountInstructors<T extends { _id: unknown; instructorIds?: Teacher[] }>(institutionId: string, cohorts: T[]) {
  const own: (Teacher & { cohortId: unknown })[] = await User.find({ institutionId, role: "INSTRUCTOR", cohortId: { $in: cohorts.map(c => c._id) } }).select("name email cohortId").sort({ name: 1 }).lean();
  for (const cohort of cohorts) {
    const listed = new Set((cohort.instructorIds ?? []).map(i => String(i._id)));
    const extra = own.filter(u => String(u.cohortId) === String(cohort._id) && !listed.has(String(u._id))).map(u => ({ _id: u._id, name: u.name, email: u.email }));
    cohort.instructorIds = [...(cohort.instructorIds ?? []), ...extra];
  }
  return cohorts;
}

/** Which submissions a user may see or act on. */
export async function submissionScope(user: SessionUser): Promise<Query> {
  const scope: Query = { institutionId: user.institutionId };
  if (user.role === "STUDENT") return { ...scope, studentId: user.id };
  const cohorts = await staffCohortIds(user);
  return cohorts ? { ...scope, cohortId: { $in: cohorts } } : scope;
}

/** Which people a user may see. */
export async function peopleScope(user: SessionUser): Promise<Query> {
  const scope: Query = { institutionId: user.institutionId };
  if (user.role === "ADMIN") return scope;
  if (user.role === "STUDENT") return { ...scope, _id: user.id };
  const cohorts = (await staffCohortIds(user)) ?? [];
  return { ...scope, $or: [{ _id: user.id }, { role: "STUDENT", cohortId: { $in: cohorts } }] };
}

/** Which sessions a user may see. */
export function sessionScope(user: SessionUser): Query {
  const scope: Query = { institutionId: user.institutionId };
  if (user.role === "INSTRUCTOR") return { ...scope, instructorId: user.id };
  if (user.role === "STUDENT") return user.cohortId ? { ...scope, cohortId: user.cohortId } : NOTHING;
  return scope;
}

/* -------------------------------------------------------------- dashboard */

export const REVIEWABLE = ["SUBMITTED", "AWAITING_PEER_REVIEW", "AWAITING_INSTRUCTOR_REVIEW", "RESUBMITTED"];
const EVALUATED = ["APPROVED", "CHANGES_REQUESTED", "REJECTED"];
const ATTENDED = ["PRESENT", "LATE"];
const ratio = (part: number, whole: number) => (whole > 0 ? Math.min(1, part / whole) : null);

async function upcomingSessions(user: SessionUser) {
  const sessions = await Session.find({ ...sessionScope(user), startsAt: { $gte: new Date() }, status: "SCHEDULED" })
    .sort({ startsAt: 1 }).limit(5).populate("cohortId", "name").populate("instructorId", "name").lean();
  return JSON.parse(JSON.stringify(sessions));
}

export async function studentDashboard(user: SessionUser) {
  await connectDb();
  const cohortScope = user.cohortId ? { institutionId: user.institutionId, cohortId: user.cohortId } : null;
  const [upcoming, attendance, assignments, mine, cohortSize] = await Promise.all([
    upcomingSessions(user),
    Attendance.countDocuments({ studentId: user.id, status: { $in: ATTENDED } }),
    cohortScope ? Assignment.find(cohortScope).select("problems._id").lean() : [],
    Submission.find({ institutionId: user.institutionId, studentId: user.id }).select("status").lean(),
    cohortScope ? User.countDocuments({ ...cohortScope, role: "STUDENT", status: "ACTIVE" }) : 0,
  ]);
  // Pending work: assigned problems that are neither approved nor waiting on a reviewer.
  const assigned = assignments.reduce((n: number, a: { problems?: unknown[] }) => n + (a.problems?.length ?? 0), 0);
  const settled = mine.filter((s: { status: string }) => s.status === "APPROVED" || REVIEWABLE.includes(s.status)).length;
  const { leaderboard } = await import("./reports");
  const me = user.cohortId ? (await leaderboard(user.institutionId, user.cohortId)).find(r => r.id === user.id) : undefined;
  const rank = me?.rank ?? null, own = me?.verified ?? 0, points = me?.points ?? 0;
  return { upcoming, attendance, pending: Math.max(0, assigned - settled), rank, cohortSize, verified: own, points };
}

export async function staffDashboard(user: SessionUser) {
  await connectDb();
  const institution = { institutionId: user.institutionId };
  const cohortIds = await staffCohortIds(user);
  const inCohorts = cohortIds ? { ...institution, cohortId: { $in: cohortIds } } : institution;
  const cohortFilter = cohortIds ? { ...institution, _id: { $in: cohortIds } } : institution;
  const now = new Date();
  const [upcoming, students, cohorts, pending, totalSubmissions, evaluated, approved, pastSessions, modules] = await Promise.all([
    upcomingSessions(user),
    User.find({ ...inCohorts, role: "STUDENT", status: "ACTIVE" }).select("cohortId").lean(),
    Cohort.countDocuments({ ...cohortFilter, status: "ACTIVE" }),
    Submission.countDocuments({ ...inCohorts, status: { $in: REVIEWABLE } }),
    Submission.countDocuments(inCohorts),
    Submission.countDocuments({ ...inCohorts, status: { $in: EVALUATED } }),
    Submission.countDocuments({ ...inCohorts, status: "APPROVED" }),
    Session.find({ ...inCohorts, endsAt: { $lt: now }, status: { $ne: "CANCELLED" } }).select("cohortId").lean(),
    Module.find({ ...institution, status: "PUBLISHED" }).select("minimumVerified").lean(),
  ]);
  const perCohort = new Map<string, number>();
  for (const s of students) if (s.cohortId) perCohort.set(String(s.cohortId), (perCohort.get(String(s.cohortId)) ?? 0) + 1);
  const expected = pastSessions.reduce((n: number, s: { cohortId: unknown }) => n + (perCohort.get(String(s.cohortId)) ?? 0), 0);
  const present = pastSessions.length
    ? await Attendance.countDocuments({ sessionId: { $in: pastSessions.map((s: { _id: unknown }) => s._id) }, status: { $in: ATTENDED } })
    : 0;
  const target = modules.reduce((n: number, m: { minimumVerified?: number }) => n + (m.minimumVerified ?? 0), 0) * students.length;
  return {
    upcoming,
    students: students.length,
    cohorts,
    pending,
    // Each value is a 0..1 ratio, or null when there is nothing to measure yet.
    pulse: { attendance: ratio(present, expected), curriculum: ratio(approved, target), evaluations: ratio(evaluated, totalSubmissions) },
  };
}

/* ------------------------------------------------------------ eligibility */

export async function eligibility(studentId: string, institutionId: string) {
  await connectDb();
  // A student follows the curriculum of the course their cohort is studying.
  const student = await User.findOne({ _id: studentId, institutionId }).select("cohortId").lean();
  const course = await courseFor(institutionId, student?.cohortId);
  const modules = await Module.find({ institutionId, courseId: course._id, status: "PUBLISHED" }).sort({ order: 1 }).lean();
  const assignments = await Assignment.find({ institutionId }).select("moduleId").lean();
  const assignmentMap = new Map<string, string>(assignments.map((a: { _id: unknown; moduleId: unknown }) => [String(a._id), String(a.moduleId)]));
  const approved = await Submission.find({ institutionId, studentId, status: "APPROVED" }).select("assignmentId problemId").lean();
  const counts = new Map<string, Set<string>>();
  for (const s of approved) {
    const moduleId = assignmentMap.get(String(s.assignmentId));
    if (!moduleId) continue;
    const set = counts.get(moduleId) ?? new Set<string>();
    set.add(String(s.problemId));
    counts.set(moduleId, set);
  }
  let previousComplete = true;
  return modules.map((m: { _id: unknown; name: string; order: number; description?: string; minimumVerified?: number }, index: number) => {
    const minimumVerified = Math.max(1, m.minimumVerified ?? 1);
    const verified = counts.get(String(m._id))?.size ?? 0;
    const unlocked = index === 0 || previousComplete;
    const complete = verified >= minimumVerified;
    previousComplete = complete;
    return { ...m, minimumVerified, verified, unlocked, complete, remaining: Math.max(0, minimumVerified - verified) };
  });
}

/* ------------------------------------------------------------- similarity */

const KEYWORDS = new Set(
  ("if else for while do switch case default break continue return function def class struct new delete try catch finally throw " +
    "import from include using namespace public private protected static final const let var void int long float double char bool " +
    "boolean string true false null None nullptr in not and or is lambda yield async await this self elif pass with as range len print")
    .split(" ")
);

function codeTokens(code: string) {
  const stripped = code.replace(/\/\*[\s\S]*?\*\/|\/\/.*$|^\s*#(?!\s*(include|define)).*$/gm, "");
  const tokens = stripped.match(/[A-Za-z_]\w*|\d+(?:\.\d+)?|[^\s\w]/g) ?? [];
  // Identifier names are the cheapest thing to change when copying, so they are erased; structure and keywords are kept.
  return tokens.map(t => (/^[A-Za-z_]/.test(t) && !KEYWORDS.has(t) ? "v" : t));
}

export function normalizeCode(code: string) {
  return codeTokens(code).join(" ");
}

/** Jaccard overlap of 3-token shingles, 0..1. A signal for manual review, not proof of copying. */
export function similarity(a: string, b: string) {
  const shingles = (code: string) => {
    const tokens = codeTokens(code);
    const set = new Set<string>();
    if (tokens.length < 3) { if (tokens.length) set.add(tokens.join(" ")); return set; }
    for (let i = 0; i + 3 <= tokens.length; i++) set.add(tokens.slice(i, i + 3).join(" "));
    return set;
  };
  const A = shingles(a), B = shingles(b);
  const union = new Set([...A, ...B]).size;
  return union ? [...A].filter(x => B.has(x)).length / union : 0;
}

export const SIMILARITY_THRESHOLD = 0.85;

type Deadlined = { deadline?: Date | string | null; extensions?: { studentId: unknown; deadline?: Date | string | null }[] };
/** A student's own deadline: their extension if they have one, otherwise the assignment's. */
export function effectiveDeadline(assignment: Deadlined, studentId: string) {
  const extension = assignment.extensions?.find(e => String(e.studentId) === studentId)?.deadline;
  const value = extension ?? assignment.deadline;
  return value ? new Date(value) : null;
}

/** Whether a student may still submit, and whether doing so now would count as late. */
export function submissionWindow(assignment: Deadlined, studentId: string, lateSubmissionDays: number, now = Date.now()) {
  const deadline = effectiveDeadline(assignment, studentId);
  if (!deadline || deadline.getTime() >= now) return { open: true, late: false, deadline };
  return { open: now <= deadline.getTime() + lateSubmissionDays * 86_400_000, late: true, deadline };
}

/* ------------------------------------------------------------ submissions */

export async function createSubmission(user: SessionUser, input: z.infer<typeof submissionSchema>) {
  if (!user.cohortId) throw new HttpError(403, "You are not enrolled in a cohort");
  await connectDb();
  const assignment = await Assignment.findOne({ _id: input.assignmentId, institutionId: user.institutionId, cohortId: user.cohortId }).lean();
  if (!assignment) throw notFound("Assignment");
  if (!assignment.problems?.some((p: { _id: unknown }) => String(p._id) === input.problemId)) {
    throw new HttpError(400, "That problem is not part of this assignment");
  }
  const settings = await getSettings(user.institutionId);
  const deadline = effectiveDeadline(assignment, user.id);
  let late = false;
  if (deadline && deadline.getTime() < Date.now()) {
    // Past the deadline, work is accepted only inside the institution's late window, and flagged.
    if (Date.now() > deadline.getTime() + settings.lateSubmissionDays * 86_400_000) throw new HttpError(409, "The deadline for this assignment has passed");
    late = true;
  }
  const moduleState = (await eligibility(user.id, user.institutionId)).find((m: { _id: unknown }) => String(m._id) === String(assignment.moduleId));
  if (!moduleState?.unlocked) throw new HttpError(403, "Complete the previous module to unlock this assignment");

  let audioUrl: string | undefined;
  if (input.audioUploadId) {
    if (!(await Upload.exists({ _id: input.audioUploadId, ownerId: user.id, kind: "AUDIO" }))) throw new HttpError(400, "That recording was not uploaded. Record it again.");
    audioUrl = `/api/files/${input.audioUploadId}`;
    await Upload.updateOne({ _id: input.audioUploadId }, { cohortId: user.cohortId });
  } else if (assignment.audioRequired) {
    throw new HttpError(400, "This assignment needs a spoken explanation. Record one before submitting.");
  }
  const kind: "CODE" | "LINK" | "TEXT" = (assignment.problems as { _id: unknown; kind?: "CODE" | "LINK" | "TEXT" }[]).find(p => String(p._id) === input.problemId)?.kind ?? "CODE";
  const invalid = (_field: string, message: string) => new HttpError(400, message);
  if (kind === "LINK") { if (!input.link) throw invalid("link", "Paste the link to your work"); }
  else if ((input.code?.trim().length ?? 0) < 10) throw invalid("code", kind === "TEXT" ? "Write at least a sentence" : "Paste your solution code");
  if (kind === "CODE" && !input.language) throw invalid("language", "Choose the language you used");
  const language = kind === "CODE" ? input.language : undefined;
  const version = { code: kind === "LINK" ? undefined : input.code, link: kind === "LINK" ? input.link : undefined, confidence: input.confidence, explanation: input.explanation, leetcodeUrl: input.leetcodeUrl || undefined, audioUrl, submittedAt: new Date() };
  const key = { assignmentId: input.assignmentId, problemId: input.problemId, studentId: user.id };
  let item = await Submission.findOne(key);
  const first = !item;
  if (!item) {
    item = new Submission({ ...key, institutionId: user.institutionId, cohortId: user.cohortId, language, status: "AWAITING_INSTRUCTOR_REVIEW", versions: [version], late });
  } else {
    if (item.status === "APPROVED") throw new HttpError(409, "This solution is already approved and cannot be replaced");
    // Versions are append-only. Feedback stays attached to the version it was given for.
    if (item.evaluation?.evaluatedAt) {
      const last = item.versions[item.versions.length - 1];
      if (last) last.evaluation = { marks: item.evaluation.marks, comments: item.evaluation.comments, evaluatorId: item.evaluation.evaluatorId, evaluatedAt: item.evaluation.evaluatedAt };
      item.set("evaluation", undefined);
    }
    item.versions.push(version);
    item.language = language;
    item.status = "RESUBMITTED";
    item.late = late;
  }

  // Only code is compared between classmates; links and written answers are not.
  const others = kind !== "CODE" ? [] : await Submission.find({ assignmentId: input.assignmentId, problemId: input.problemId, studentId: { $ne: user.id } }).select("versions.code").lean();
  item.similarityFlags = others
    .map((o: { _id: unknown; versions?: { code?: string }[] }) => ({ otherSubmissionId: o._id, score: similarity(input.code ?? "", o.versions?.at(-1)?.code ?? "") }))
    .filter((f: { score: number }) => f.score >= SIMILARITY_THRESHOLD);
  await item.save();

  // First attempts on peer-reviewed assignments go to a classmate before the instructor.
  if (first && assignment.peerReview) {
    const { assignPeerReviewer } = await import("./peer");
    if (await assignPeerReviewer(item)) {
      item.status = "AWAITING_PEER_REVIEW";
      await item.save();
    }
  }
  return item;
}


export async function evaluateSubmission(user: SessionUser, id: string, input: z.infer<typeof evaluationSchema>) {
  await connectDb();
  const scope = { _id: id, ...(await submissionScope(user)) };
  // With rubric scores, the mark is their total scaled to 100; each score is capped at its criterion's maximum.
  let marks = input.marks ?? 0;
  let rubric: { key: string; label: string; score: number; max: number }[] | undefined;
  if (input.rubric && Object.keys(input.rubric).length) {
    const criteria = await rubricFor(user.institutionId, (await Submission.findById(id).select("cohortId").lean())?.cohortId);
    rubric = criteria.map(c => ({ key: c.key, label: c.label, max: c.max, score: Math.min(c.max, input.rubric![c.key] ?? 0) }));
    const total = rubric.reduce((n, c) => n + c.max, 0);
    marks = total ? Math.round((rubric.reduce((n, c) => n + c.score, 0) / total) * 100) : 0;
  }
  const item = await Submission.findOneAndUpdate(
    { ...scope, status: { $in: REVIEWABLE } },
    { status: input.status, evaluation: { marks, rubric, comments: input.comments, evaluatorId: user.id, evaluatedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!item) {
    if (await Submission.exists(scope)) throw new HttpError(409, "This submission has already been evaluated");
    throw notFound("Submission");
  }
  // An approved problem comes back for revision from memory after a few days.
  if (input.status === "APPROVED") await (await import("./learn")).scheduleRevision(item);
  const outcome = { APPROVED: "approved", CHANGES_REQUESTED: "returned for changes", REJECTED: "rejected" }[input.status];
  await notify([item.studentId], { type: "EVALUATION", title: `Your solution was ${outcome}`, message: input.comments, link: `/submissions/${item._id}` });
  await audit(user, { action: "submission.evaluate", targetType: "Submission", targetId: item._id, summary: `Marked a submission ${outcome} with ${marks}/100` });
  return item;
}

/** Puts an evaluated submission back in the queue. The earlier decision stays on the version it was given for. */
export async function reopenSubmission(user: SessionUser, id: string) {
  await connectDb();
  const item = await Submission.findOne({ _id: id, ...(await submissionScope(user)), status: { $in: EVALUATED } });
  if (!item) throw notFound("Evaluated submission");
  const previous = `${item.status.toLowerCase().replaceAll("_", " ")}, ${item.evaluation?.marks ?? 0}/100`;
  const last = item.versions[item.versions.length - 1];
  if (last && item.evaluation?.evaluatedAt) last.evaluation = item.evaluation.toObject ? item.evaluation.toObject() : item.evaluation;
  item.set("evaluation", undefined);
  item.status = "AWAITING_INSTRUCTOR_REVIEW";
  await item.save();
  await notify([item.studentId], { type: "EVALUATION", title: "Your solution is being re-evaluated", link: `/submissions/${item._id}` });
  await audit(user, { action: "submission.reopen", targetType: "Submission", targetId: item._id, summary: `Reopened a submission for re-evaluation (was ${previous})` });
  return item;
}

export async function addInlineComment(user: SessionUser, id: string, input: z.infer<typeof inlineCommentSchema>) {
  await connectDb();
  const item = await Submission.findOne({ _id: id, ...(await submissionScope(user)) });
  const version = item?.versions.id(input.versionId);
  if (!item || !version) throw notFound("Submission");
  if (input.line > (version.code ?? "").split("\n").length) throw new HttpError(400, "That line does not exist in this version");
  version.comments.push({ line: input.line, text: input.text, authorId: user.id });
  await item.save();
  await notify([item.studentId], { type: "EVALUATION", title: `New comment on line ${input.line} of your solution`, message: input.text, link: `/submissions/${item._id}` });
  return version.comments[version.comments.length - 1];
}

/* ------------------------------------------------------------- attendance */

type AttendanceRules = { attendanceOpensBeforeMinutes: number; lateAfterMinutes: number };
const DEFAULT_RULES: AttendanceRules = { attendanceOpensBeforeMinutes: 15, lateAfterMinutes: 10 };

/** Attendance opens shortly before a session and closes when it ends. */
export function attendanceState(session: { startsAt: Date | string; endsAt: Date | string }, now = Date.now(), rules: AttendanceRules = DEFAULT_RULES) {
  const start = new Date(session.startsAt).getTime(), end = new Date(session.endsAt).getTime();
  if (now < start - rules.attendanceOpensBeforeMinutes * 60_000) return "NOT_OPEN" as const;
  if (now > end) return "CLOSED" as const;
  return now > start + rules.lateAfterMinutes * 60_000 ? ("LATE" as const) : ("ON_TIME" as const);
}

function assertAttendanceOpen(session: { startsAt: Date; endsAt: Date }, rules: AttendanceRules) {
  const state = attendanceState(session, Date.now(), rules);
  if (state === "NOT_OPEN") throw new HttpError(409, `Attendance opens ${rules.attendanceOpensBeforeMinutes} minutes before the session starts`);
  if (state === "CLOSED") throw new HttpError(409, "Attendance for this session has closed");
  return state;
}

export async function issueAttendanceToken(user: SessionUser, sessionId: string) {
  await connectDb();
  const query: Query = { _id: sessionId, institutionId: user.institutionId, status: "SCHEDULED" };
  if (user.role === "INSTRUCTOR") query.instructorId = user.id;
  const session = await Session.findOne(query);
  if (!session) throw notFound("Session");
  const settings = await getSettings(user.institutionId);
  assertAttendanceOpen(session, settings);
  const ttl = Math.min(120, Math.max(5, settings.attendanceTokenSeconds));
  return { token: attendanceToken(String(session._id), String(session.cohortId), ttl), expiresIn: ttl };
}

export async function markAttendance(token: string, user: SessionUser) {
  const payload = await verifyAttendanceToken(token);
  if (!payload || user.role !== "STUDENT" || !user.cohortId || payload.cohortId !== user.cohortId) {
    throw new HttpError(400, "This attendance code is invalid or expired");
  }
  await connectDb();
  const session = await Session.findOne({ _id: payload.sessionId, institutionId: user.institutionId, cohortId: user.cohortId, status: "SCHEDULED" });
  if (!session) throw new HttpError(409, "Attendance is not active for this session");
  const state = assertAttendanceOpen(session, await getSettings(user.institutionId));
  return Attendance.findOneAndUpdate(
    { sessionId: payload.sessionId, studentId: user.id },
    { $setOnInsert: { status: state === "LATE" ? "LATE" : "PRESENT", markedAt: new Date(), source: "QR" } },
    { upsert: true, returnDocument: "after" }
  );
}

const attendanceKey = () => derivedKey("attendance-token");
const sign = (data: string) => crypto.createHmac("sha256", attendanceKey()).update(data).digest("base64url");

export function attendanceToken(sessionId: string, cohortId: string, ttl = 15) {
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const data = `${sessionId}.${cohortId}.${exp}`;
  return Buffer.from(`${data}.${sign(data)}`).toString("base64url");
}

export async function verifyAttendanceToken(token: string) {
  try {
    const [sessionId, cohortId, exp, sig] = Buffer.from(token, "base64url").toString().split(".");
    const expected = sign(`${sessionId}.${cohortId}.${exp}`);
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) || Number(exp) < Date.now() / 1000) return null;
    return { sessionId, cohortId };
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------- passwords */

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

/** A one-time password for a newly created account. The holder must replace it at first sign-in. */
export function temporaryPassword() {
  return crypto.randomBytes(12).toString("base64url");
}

/* ----------------------------------------------------------------- people */

/** Confirms a cohort belongs to the institution before anything is attached to it. */
export async function requireCohort(institutionId: string, cohortId: string) {
  await connectDb();
  const cohort = await Cohort.findOne({ _id: cohortId, institutionId }).lean();
  if (!cohort) throw new HttpError(400, "That cohort does not exist in your institution");
  return cohort;
}
