import { z } from "zod";
import { Types } from "mongoose";
import { connectDb } from "./db";
import { HttpError, forbidden, notFound } from "./http";
import { Assignment, StudyFocus, StudyTask, Submission } from "./models";
import { learningPath } from "./path";
import type { SessionUser } from "./auth";

export type Kind = "TASK" | "ASSIGNMENT" | "NOTES";
export type Status = "TODO" | "DOING" | "DONE";
export type StudyTaskView = { id: string; title: string; kind: Kind; status: Status; minutes: number; href?: string };
export type Counts = Record<Kind, number>;
export type FocusView = { taskId: string | null; kind: Kind; minutes: number; endsAt: number } | null;
export type Pick = { id: string; title: string };

export const FOCUS_MINUTES = [15, 25, 45] as const;
export const BREAK_MINUTES = [5, 10, 15] as const;
const MAX_OPEN = 60;
const id24 = z.string().regex(/^[a-f\d]{24}$/i);

export const taskSchema = z.object({ title: z.string().trim().max(120).optional(), kind: z.enum(["TASK", "ASSIGNMENT", "NOTES"]).default("TASK"), refId: id24.optional() });
export const taskPatchSchema = z.object({ title: z.string().trim().min(2).max(120).optional(), status: z.enum(["TODO", "DOING", "DONE"]).optional() });
export const focusSchema = z.object({ taskId: id24.nullable().optional(), minutes: z.coerce.number().refine(n => (FOCUS_MINUTES as readonly number[]).includes(n), "Pick 15, 25 or 45 minutes") });

function student(user: SessionUser) {
  if (user.role !== "STUDENT") throw forbidden();
  return user;
}
const href = (kind: Kind, refId?: unknown) => (!refId ? undefined : kind === "ASSIGNMENT" ? `/assignments/${refId}` : kind === "NOTES" ? `/curriculum/${refId}` : undefined);
type Doc = { _id: unknown; title: string; kind: Kind; status: Status; minutes?: number; refId?: unknown };
const view = (t: Doc): StudyTaskView => ({ id: String(t._id), title: t.title, kind: t.kind, status: t.status, minutes: t.minutes ?? 0, href: href(t.kind, t.refId) });

/** What a student can pick instead of typing a task: their cohort's assignments and their course's modules. */
export async function studyPicks(user: SessionUser): Promise<{ assignments: Pick[]; notes: Pick[] }> {
  student(user);
  await connectDb();
  if (!user.cohortId) return { assignments: [], notes: [] };
  const [assignments, path, approved] = await Promise.all([
    Assignment.find({ institutionId: user.institutionId, cohortId: user.cohortId }).select("title moduleId problems._id").sort({ deadline: -1 }).limit(100).lean() as Promise<{ _id: unknown; title: string; moduleId?: unknown; problems?: { _id: unknown }[] }[]>,
    learningPath(user),
    Submission.find({ studentId: user.id, status: "APPROVED" }).select("assignmentId problemId").lean() as Promise<{ assignmentId: unknown; problemId: unknown }[]>,
  ]);
  // Only work that is open to this student and not finished yet is worth a focus block.
  const open = new Set(path.modules.filter(m => m.unlocked).map(m => m.id));
  const solved = new Set(approved.map(s => `${s.assignmentId}:${s.problemId}`));
  const unfinished = (a: { _id: unknown; problems?: { _id: unknown }[] }) => !a.problems?.length || a.problems.some(p => !solved.has(`${a._id}:${p._id}`));
  return {
    assignments: assignments.filter(a => open.has(String(a.moduleId)) && unfinished(a)).map(a => ({ id: String(a._id), title: a.title })),
    notes: path.modules.filter(m => m.unlocked && !m.complete).map(m => ({ id: m.id, title: m.name })),
  };
}

/** The board: everything not done, plus what was finished in the last two weeks. */
export async function listTasks(user: SessionUser): Promise<StudyTaskView[]> {
  student(user);
  await connectDb();
  const recent = new Date(Date.now() - 14 * 86_400_000);
  const tasks = await StudyTask.find({ userId: user.id, $or: [{ status: { $ne: "DONE" } }, { doneAt: { $gte: recent } }] }).sort({ updatedAt: -1 }).limit(200).lean() as Doc[];
  return tasks.map(view);
}

export async function addTask(user: SessionUser, input: z.infer<typeof taskSchema>) {
  student(user);
  await connectDb();
  if (await StudyTask.countDocuments({ userId: user.id, status: { $ne: "DONE" } }) >= MAX_OPEN) throw new HttpError(400, "Your board is full. Finish or delete a few tasks first.");
  let title = input.title ?? "";
  let refId: string | undefined;
  if (input.kind !== "TASK") {
    // Only something this student can actually open may be picked.
    const picks = await studyPicks(user);
    const pick = (input.kind === "ASSIGNMENT" ? picks.assignments : picks.notes).find(p => p.id === input.refId);
    if (!pick) throw notFound(input.kind === "ASSIGNMENT" ? "Assignment" : "Module");
    refId = pick.id;
    title = title || pick.title;
  }
  if (title.length < 2) throw new HttpError(400, "Say what you are going to study");
  return view(await StudyTask.create({ institutionId: user.institutionId, userId: user.id, title, kind: input.kind, refId }));
}

export async function updateTask(user: SessionUser, id: string, input: z.infer<typeof taskPatchSchema>) {
  student(user);
  await connectDb();
  const task = await StudyTask.findOne({ _id: id, userId: user.id });
  if (!task) throw notFound("Task");
  if (input.title !== undefined) task.title = input.title;
  if (input.status !== undefined && input.status !== task.status) {
    task.status = input.status;
    task.doneAt = input.status === "DONE" ? new Date() : undefined;
    // Finishing the task you are timing ends the timer too, and keeps the minutes.
    if (input.status === "DONE") await stopFocus(user, { onlyTask: id });
  }
  await task.save();
  return view((await StudyTask.findById(id).lean()) as Doc);
}

export async function removeTask(user: SessionUser, id: string) {
  student(user);
  await connectDb();
  const gone = await StudyTask.findOneAndDelete({ _id: id, userId: user.id });
  if (!gone) throw notFound("Task");
  await StudyFocus.deleteOne({ userId: user.id, taskId: id });
  return { deleted: true };
}

/** Start a focus block. It replaces any block already running, whose minutes are kept. */
export async function startFocus(user: SessionUser, input: z.infer<typeof focusSchema>, now = Date.now()) {
  student(user);
  await connectDb();
  await stopFocus(user, {}, now);
  let kind: Kind = "TASK";
  let taskId: string | null = null;
  if (input.taskId) {
    const task = await StudyTask.findOne({ _id: input.taskId, userId: user.id });
    if (!task) throw notFound("Task");
    if (task.status !== "DOING") { task.status = "DOING"; task.doneAt = undefined; await task.save(); }
    kind = task.kind; taskId = String(task._id);
  }
  const endsAt = now + input.minutes * 60_000;
  await StudyFocus.updateOne({ userId: user.id }, { $set: { institutionId: user.institutionId, taskId, kind, minutes: input.minutes, startedAt: new Date(now), endsAt: new Date(endsAt) } }, { upsert: true });
  return { taskId, kind, minutes: input.minutes, endsAt } satisfies NonNullable<FocusView>;
}

/**
 * End the running block, if there is one. The time is worked out here from when it started,
 * never taken from the browser, and whole minutes are added to the task.
 */
export async function stopFocus(user: SessionUser, opts: { onlyTask?: string } = {}, now = Date.now()) {
  student(user);
  await connectDb();
  const focus = await StudyFocus.findOneAndDelete({ userId: user.id, ...(opts.onlyTask ? { taskId: opts.onlyTask } : {}) }).lean() as { taskId?: unknown; startedAt: Date; endsAt: Date } | null;
  if (!focus) return { minutes: 0 };
  const minutes = Math.max(0, Math.floor((Math.min(now, focus.endsAt.getTime()) - focus.startedAt.getTime()) / 60_000));
  if (minutes && focus.taskId) await StudyTask.updateOne({ _id: focus.taskId, userId: user.id }, { $inc: { minutes } });
  return { minutes };
}

export async function myFocus(user: SessionUser, now = Date.now()): Promise<FocusView> {
  await connectDb();
  const f = await StudyFocus.findOne({ userId: user.id, endsAt: { $gt: new Date(now) } }).lean() as { taskId?: unknown; kind: Kind; minutes: number; endsAt: Date } | null;
  return f ? { taskId: f.taskId ? String(f.taskId) : null, kind: f.kind, minutes: f.minutes, endsAt: f.endsAt.getTime() } : null;
}

/** How many other students are in a focus block right now, by what they are working on. Numbers only. */
export async function studyingNow(user: SessionUser, now = Date.now()): Promise<Counts> {
  await connectDb();
  const rows: { _id: Kind; n: number }[] = await StudyFocus.aggregate([
    { $match: { institutionId: new Types.ObjectId(user.institutionId), userId: { $ne: new Types.ObjectId(user.id) }, endsAt: { $gt: new Date(now) } } },
    { $group: { _id: "$kind", n: { $sum: 1 } } },
  ]);
  const counts: Counts = { TASK: 0, ASSIGNMENT: 0, NOTES: 0 };
  for (const r of rows) if (r._id in counts) counts[r._id] = r.n;
  return counts;
}

/** A block whose time has run out is closed here, so its minutes count even if the tab was shut. */
export async function settleFocus(user: SessionUser, now = Date.now()) {
  await connectDb();
  if (await StudyFocus.exists({ userId: user.id, endsAt: { $lte: new Date(now) } })) await stopFocus(user, {}, now);
}

export async function studyRoom(user: SessionUser) {
  student(user);
  await settleFocus(user);
  const [tasks, counts, focus] = await Promise.all([listTasks(user), studyingNow(user), myFocus(user)]);
  return { tasks, counts, focus };
}
