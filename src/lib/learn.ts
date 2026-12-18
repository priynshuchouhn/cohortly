import { z } from "zod";
import { connectDb } from "./db";
import { Assignment, HintUse, Mistake, Revision, Submission } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, forbidden, notFound } from "./http";
import { audit } from "./audit";
import { requireCohortAccess } from "./manage";
import { objectId } from "./validation";

const DAY = 86_400_000;

/* ------------------------------------------------------------------ hints */

export const hintsSchema = z.object({
  problemId: objectId,
  hints: z.array(z.string().trim().min(1).max(600)).max(3).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(5).optional(),
});

export const cleanTags = (tags?: string[]) => [...new Set((tags ?? []).map(t => t.trim().toLowerCase()).filter(Boolean))].slice(0, 5);

/** Staff set a problem's hints (shown in this order) and pattern tags. */
export async function setHints(user: SessionUser, assignmentId: string, input: z.infer<typeof hintsSchema>) {
  await connectDb();
  const assignment = await Assignment.findOne({ _id: assignmentId, institutionId: user.institutionId });
  if (!assignment) throw notFound("Assignment");
  await requireCohortAccess(user, assignment.cohortId);
  const problem = assignment.problems.id(input.problemId);
  if (!problem) throw notFound("Problem");
  if (input.hints) problem.hints = input.hints;
  if (input.tags) problem.tags = cleanTags(input.tags);
  await assignment.save();
  await audit(user, { action: "assignment.hints", targetType: "Assignment", targetId: assignment._id, summary: `Updated hints and tags for "${problem.title}"` });
  return { hints: problem.hints, tags: problem.tags };
}

/** What a student has revealed so far, and how many hints exist. */
export async function hintState(user: SessionUser, assignmentId: string, problemId: string) {
  await connectDb();
  const assignment = await Assignment.findOne({ _id: assignmentId, institutionId: user.institutionId, cohortId: user.cohortId }).select("problems._id problems.hints").lean();
  const hints: string[] = assignment?.problems?.find((p: { _id: unknown }) => String(p._id) === problemId)?.hints ?? [];
  const used = (await HintUse.findOne({ studentId: user.id, assignmentId, problemId }).lean())?.count ?? 0;
  return { total: hints.length, revealed: hints.slice(0, Math.min(used, hints.length)) };
}

/** Reveals the next hint and records that it was used. */
export async function revealHint(user: SessionUser, assignmentId: string, problemId: string) {
  if (user.role !== "STUDENT" || !user.cohortId) throw forbidden();
  const state = await hintState(user, assignmentId, problemId);
  if (!state.total) throw notFound("Hint");
  if (state.revealed.length >= state.total) return state;
  await HintUse.updateOne({ studentId: user.id, assignmentId, problemId }, { $set: { institutionId: user.institutionId, count: state.revealed.length + 1 } }, { upsert: true });
  return hintState(user, assignmentId, problemId);
}

/* --------------------------------------------------------------- revision */

/** Days until the next look, by stage. After the last one the problem is considered learned. */
export const REVISION_GAPS = [3, 7, 21];

/** Queues an approved problem to come back in three days. Does nothing if it is already queued. */
export async function scheduleRevision(submission: { institutionId: unknown; cohortId: unknown; studentId: unknown; assignmentId: unknown; problemId: unknown }, now = Date.now()) {
  try {
    const assignment = await Assignment.findById(submission.assignmentId).select("problems._id problems.title problems.url problems.kind").lean();
    const problem = assignment?.problems?.find((p: { _id: unknown }) => String(p._id) === String(submission.problemId));
    if (!problem || (problem.kind && problem.kind !== "CODE")) return;
    await Revision.updateOne(
      { studentId: submission.studentId, assignmentId: submission.assignmentId, problemId: submission.problemId },
      { $setOnInsert: { institutionId: submission.institutionId, cohortId: submission.cohortId, title: problem.title, url: problem.url, stage: 0, dueAt: new Date(now + REVISION_GAPS[0] * DAY), history: [] } },
      { upsert: true }
    );
  } catch (error) {
    console.error("Could not schedule a revision", error);
  }
}

export type RevisionRow = { _id: unknown; title?: string; url?: string; stage: number; dueAt: Date; doneAt?: Date; assignmentId: unknown; problemId: unknown };

export async function revisionsFor(studentId: string, now = Date.now()) {
  await connectDb();
  const all: RevisionRow[] = await Revision.find({ studentId, doneAt: { $exists: false } }).sort({ dueAt: 1 }).lean();
  return { due: all.filter(r => new Date(r.dueAt).getTime() <= now), later: all.filter(r => new Date(r.dueAt).getTime() > now), learned: await Revision.countDocuments({ studentId, doneAt: { $exists: true } }) };
}

/** Remembered it: move to the next, longer gap. Did not: start again in three days. */
export async function markRevision(user: SessionUser, id: string, remembered: boolean, now = Date.now()) {
  await connectDb();
  const item = await Revision.findOne({ _id: id, studentId: user.id });
  if (!item) throw notFound("Revision");
  if (item.doneAt) throw new HttpError(409, "You have already finished revising this one");
  if (new Date(item.dueAt).getTime() > now) throw new HttpError(409, "This one is not due yet");
  item.history.push({ at: new Date(now), remembered });
  if (!remembered) { item.stage = 0; item.dueAt = new Date(now + REVISION_GAPS[0] * DAY); }
  else if (item.stage + 1 >= REVISION_GAPS.length) { item.stage = REVISION_GAPS.length; item.doneAt = new Date(now); }
  else { item.stage += 1; item.dueAt = new Date(now + REVISION_GAPS[item.stage] * DAY); }
  await item.save();
  return { stage: item.stage, dueAt: item.dueAt, done: Boolean(item.doneAt) };
}

/* --------------------------------------------------------------- mistakes */

export const MISTAKE_CATEGORIES = ["Misread the problem", "Wrong approach", "Missed an edge case", "Off-by-one or index", "Too slow (complexity)", "Bug or syntax", "Other"] as const;
export const mistakeSchema = z.object({ submissionId: objectId.optional(), problemTitle: z.string().trim().max(160).optional(), category: z.enum(MISTAKE_CATEGORIES), note: z.string().trim().min(3).max(500) });

export async function addMistake(user: SessionUser, input: z.infer<typeof mistakeSchema>) {
  if (user.role !== "STUDENT") throw forbidden();
  await connectDb();
  let problemTitle = input.problemTitle;
  if (input.submissionId) {
    const submission = await Submission.findOne({ _id: input.submissionId, studentId: user.id }).populate("assignmentId", "problems._id problems.title").lean();
    if (!submission) throw notFound("Submission");
    problemTitle = submission.assignmentId?.problems?.find((p: { _id: unknown }) => String(p._id) === String(submission.problemId))?.title ?? problemTitle;
  }
  return Mistake.create({ institutionId: user.institutionId, cohortId: user.cohortId || undefined, studentId: user.id, submissionId: input.submissionId, problemTitle, category: input.category, note: input.note });
}

export async function removeMistake(user: SessionUser, id: string) {
  await connectDb();
  const gone = await Mistake.findOneAndDelete({ _id: id, studentId: user.id });
  if (!gone) throw notFound("Entry");
}

export type MistakeRow = { _id: unknown; category: string; note: string; problemTitle?: string; submissionId?: unknown; createdAt: Date };

/** A student's journal with how often each kind of mistake comes up, most frequent first. */
export async function mistakesFor(institutionId: string, studentId: string) {
  await connectDb();
  const entries: MistakeRow[] = await Mistake.find({ institutionId, studentId }).sort({ createdAt: -1 }).limit(200).lean();
  const counts = new Map<string, number>();
  for (const e of entries) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  return { entries, counts: [...counts].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count) };
}

/* --------------------------------------------------------------- patterns */

export type PatternRow = { tag: string; assigned: number; attempted: number; approved: number };

/** For each pattern tag in a cohort's assignments: how many problems carry it and how far this student has got. */
export async function patternStats(institutionId: string, cohortId: unknown, studentId: string): Promise<PatternRow[]> {
  if (!cohortId) return [];
  await connectDb();
  const [assignments, submissions] = await Promise.all([
    Assignment.find({ institutionId, cohortId }).select("problems._id problems.tags").lean(),
    Submission.find({ institutionId, studentId }).select("assignmentId problemId status").lean(),
  ]);
  const status = new Map<string, string>(submissions.map((s: { assignmentId: unknown; problemId: unknown; status: string }) => [`${s.assignmentId}:${s.problemId}`, s.status]));
  const rows = new Map<string, PatternRow>();
  for (const a of assignments as { _id: unknown; problems?: { _id: unknown; tags?: string[] }[] }[]) for (const p of a.problems ?? []) for (const tag of p.tags ?? []) {
    const row = rows.get(tag) ?? { tag, assigned: 0, attempted: 0, approved: 0 };
    const state = status.get(`${a._id}:${p._id}`);
    row.assigned += 1;
    if (state) row.attempted += 1;
    if (state === "APPROVED") row.approved += 1;
    rows.set(tag, row);
  }
  // Weakest first: the smallest share approved, then the most left to do.
  return [...rows.values()].sort((a, b) => a.approved / a.assigned - b.approved / b.assigned || (b.assigned - b.approved) - (a.assigned - a.approved) || a.tag.localeCompare(b.tag));
}
