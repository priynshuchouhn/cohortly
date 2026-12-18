import { connectDb } from "./db";
import { Activity, Attendance, DailySolve, Mistake, Pulse, QuizAttempt, Submission } from "./models";

type Kind = "LOGIN" | "MODULE_VIEW" | "MATERIAL_OPEN" | "PROBLEM_OPEN";
type Who = { id: string; institutionId: string; cohortId?: string | null; role: string };

/**
 * Records something a student did. Only students are tracked. With `once`, the same thing is recorded a single
 * time (the first time a problem was opened); otherwise repeats within `quietMinutes` are folded into one.
 * Never throws: tracking must not break the page that triggered it.
 */
export async function logActivity(user: Who, event: { type: Kind; label?: string; link?: string; refId?: string; once?: boolean; quietMinutes?: number }) {
  if (user.role !== "STUDENT") return;
  try {
    await connectDb();
    const same = { userId: user.id, type: event.type, ...(event.refId ? { refId: event.refId } : {}) };
    if (event.once && (await Activity.exists(same))) return;
    const quiet = event.quietMinutes ?? 30;
    if (!event.once && quiet && (await Activity.exists({ ...same, at: { $gt: new Date(Date.now() - quiet * 60_000) } }))) return;
    await Activity.create({ institutionId: user.institutionId, cohortId: user.cohortId || undefined, userId: user.id, type: event.type, label: event.label, link: event.link, refId: event.refId, at: new Date() });
  } catch (error) {
    console.error("Could not record activity", error);
  }
}

export type TimelineEvent = { at: string; kind: "login" | "view" | "material" | "open" | "submit" | "feedback" | "quiz" | "attendance" | "daily" | "mistake" | "pulse"; text: string; link?: string };

/* eslint-disable @typescript-eslint/no-explicit-any -- lean documents from loosely typed models */
/** Everything one student did, newest first, drawn from the activity log and the records other features already keep. */
export async function studentTimeline(institutionId: string, studentId: string, limit = 60): Promise<TimelineEvent[]> {
  await connectDb();
  const [logged, submissions, attempts, attendance, solves, mistakes, pulses] = await Promise.all([
    Activity.find({ institutionId, userId: studentId }).sort({ at: -1 }).limit(limit).lean(),
    Submission.find({ institutionId, studentId }).select("assignmentId problemId versions.submittedAt evaluation.evaluatedAt evaluation.marks status late").populate("assignmentId", "title problems._id problems.title").lean(),
    QuizAttempt.find({ institutionId, studentId, submittedAt: { $exists: true } }).populate("quizId", "title").lean(),
    Attendance.find({ studentId }).populate("sessionId", "title institutionId").sort({ markedAt: -1 }).limit(limit).lean(),
    DailySolve.find({ institutionId, studentId }).populate("practiceId", "title").sort({ createdAt: -1 }).limit(limit).lean(),
    Mistake.find({ institutionId, studentId }).sort({ createdAt: -1 }).limit(limit).lean(),
    Pulse.find({ institutionId, studentId }).sort({ createdAt: -1 }).limit(12).lean(),
  ]);
  const events: TimelineEvent[] = [];
  const add = (at: unknown, kind: TimelineEvent["kind"], text: string, link?: string) => { if (at) events.push({ at: new Date(at as string).toISOString(), kind, text, link }); };
  const kinds: Record<string, TimelineEvent["kind"]> = { LOGIN: "login", MODULE_VIEW: "view", MATERIAL_OPEN: "material", PROBLEM_OPEN: "open" };
  const verbs: Record<string, string> = { LOGIN: "Signed in", MODULE_VIEW: "Opened module", MATERIAL_OPEN: "Opened", PROBLEM_OPEN: "Opened problem" };
  for (const a of logged as any[]) add(a.at, kinds[a.type], a.label ? `${verbs[a.type]}${a.type === "LOGIN" ? "" : `: ${a.label}`}` : verbs[a.type], a.link);
  for (const s of submissions as any[]) {
    const title = s.assignmentId?.problems?.find((p: any) => String(p._id) === String(s.problemId))?.title ?? s.assignmentId?.title ?? "a problem";
    (s.versions ?? []).forEach((v: any, i: number) => add(v.submittedAt, "submit", `${i === 0 ? "Submitted" : `Resubmitted (attempt ${i + 1})`}: ${title}${i === (s.versions.length - 1) && s.late ? " · late" : ""}`, `/submissions/${s._id}`));
    if (s.evaluation?.evaluatedAt) add(s.evaluation.evaluatedAt, "feedback", `Got feedback on ${title}: ${String(s.status).toLowerCase().replaceAll("_", " ")}${typeof s.evaluation.marks === "number" ? ` · ${s.evaluation.marks}` : ""}`, `/submissions/${s._id}`);
  }
  for (const q of attempts as any[]) add(q.submittedAt, "quiz", `Took quiz ${q.quizId?.title ?? ""}: ${q.score} of ${q.total}`, q.quizId ? `/quizzes/${q.quizId._id}` : undefined);
  for (const a of attendance as any[]) if (a.sessionId && String(a.sessionId.institutionId) === String(institutionId)) add(a.markedAt, "attendance", `${a.status === "ABSENT" ? "Missed" : a.status === "EXCUSED" ? "Excused from" : a.status === "LATE" ? "Arrived late to" : "Attended"} ${a.sessionId.title}`);
  for (const d of solves as any[]) add(d.createdAt, "daily", `Solved the daily problem${d.practiceId?.title ? `: ${d.practiceId.title}` : ""}`);
  for (const m of mistakes as any[]) add(m.createdAt, "mistake", `Logged a mistake (${m.category}) on ${m.problemTitle ?? "a problem"}`);
  for (const p of pulses as any[]) add(p.createdAt, "pulse", `Weekly check-in: difficulty ${p.difficulty}/5, confidence ${p.confidence}/5`);
  return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
/* eslint-enable @typescript-eslint/no-explicit-any */
