import { Types } from "mongoose";
import { connectDb } from "./db";
import { LearnDone, Module, User } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, notFound } from "./http";
import { courseFor } from "./courses";
import { eligibility } from "./services";

type Material = { notes?: { title: string; url: string }[]; videos?: { _id: unknown; title: string }[]; practice?: { _id: unknown; title: string }[] };
export type LearnItem = { key: string; kind: "note" | "video" | "practice"; title: string };

/** Everything in a module a student can tick off, in the order the page shows it. Keys match the activity log's. */
export function itemsOf(mod: Material): LearnItem[] {
  return [
    ...(mod.videos ?? []).map(v => ({ key: `video:${v._id}`, kind: "video" as const, title: v.title })),
    ...(mod.notes ?? []).map(n => ({ key: `note:${n.url.slice(-24)}`, kind: "note" as const, title: n.title })),
    ...(mod.practice ?? []).map(q => ({ key: `practice:${q._id}`, kind: "practice" as const, title: q.title })),
  ];
}

/** Ticks a note, video or practice question as done, or clears the tick. Students only, and only in their own course. */
export async function markDone(user: SessionUser, moduleId: string, item: string, done: boolean) {
  if (user.role !== "STUDENT") throw new HttpError(403, "Only students track their own learning");
  await connectDb();
  const mod = await Module.findOne({ _id: moduleId, institutionId: user.institutionId, status: "PUBLISHED" }).lean();
  if (!mod || String(mod.courseId) !== String((await courseFor(user.institutionId, user.cohortId))._id)) throw notFound("Module");
  if (!itemsOf(mod).some(i => i.key === item)) throw notFound("Item");
  const key = { userId: user.id, moduleId, item };
  if (done) await LearnDone.updateOne(key, { $setOnInsert: { ...key, institutionId: user.institutionId } }, { upsert: true });
  else await LearnDone.deleteOne(key);
  return { item, done };
}

/** The keys a student has ticked off in one module. */
export async function doneIn(userId: string, moduleId: string): Promise<Set<string>> {
  await connectDb();
  return new Set((await LearnDone.find({ userId, moduleId }).distinct("item")).map(String));
}

export type ModuleProgress = { id: string; name: string; order: number; unlocked: boolean; complete: boolean; total: number; done: number; next?: LearnItem };

/**
 * A student's place in their course: what they have ticked off in each module, the overall share,
 * and the next thing to open. Only items that still exist count, so removing material never leaves a gap.
 */
export async function learningPath(user: { id: string; institutionId: string }) {
  const modules = await eligibility(user.id, user.institutionId) as (Material & { _id: unknown; name: string; order: number; unlocked: boolean; complete: boolean })[];
  const ticks = await LearnDone.find({ userId: user.id, moduleId: { $in: modules.map(m => m._id) } }).select("moduleId item").lean();
  const byModule = new Map<string, Set<string>>();
  for (const t of ticks as { moduleId: unknown; item: string }[]) byModule.set(String(t.moduleId), (byModule.get(String(t.moduleId)) ?? new Set()).add(t.item));
  const path: ModuleProgress[] = modules.map(m => {
    const items = itemsOf(m);
    const ticked = byModule.get(String(m._id)) ?? new Set<string>();
    const left = items.filter(i => !ticked.has(i.key));
    return { id: String(m._id), name: m.name, order: m.order, unlocked: m.unlocked, complete: m.complete, total: items.length, done: items.length - left.length, next: left[0] };
  });
  const total = path.reduce((n, m) => n + m.total, 0);
  const done = path.reduce((n, m) => n + m.done, 0);
  // Material stays readable in locked modules, but the place to continue is the earliest module with something left.
  const current = path.find(m => m.next);
  return { modules: path, total, done, percent: total ? Math.round((done / total) * 100) : 0, current };
}

/** How many of the given students ticked each item of one module. For staff. */
export async function moduleDone(moduleId: string, studentIds: unknown[]) {
  await connectDb();
  // Aggregation does not cast ids the way queries do, so they are converted here.
  const rows: { _id: string; n: number }[] = await LearnDone.aggregate([{ $match: { moduleId: new Types.ObjectId(moduleId), userId: { $in: studentIds.map(id => new Types.ObjectId(String(id))) } } }, { $group: { _id: "$item", n: { $sum: 1 } } }]);
  const counts = new Map(rows.map(r => [r._id, r.n]));
  return (key: string) => counts.get(key) ?? 0;
}

/** For staff: how far each active student of a cohort is through the published material of its course. */
export async function cohortLearning(institutionId: string, cohortId: string) {
  await connectDb();
  const course = await courseFor(institutionId, cohortId);
  const [modules, students] = await Promise.all([
    Module.find({ institutionId, courseId: course._id, status: "PUBLISHED" }).select("notes videos practice").lean() as Promise<(Material & { _id: unknown })[]>,
    User.find({ institutionId, cohortId, role: "STUDENT", status: "ACTIVE" }).distinct("_id"),
  ]);
  // Only items that still exist count, the same rule the student's own view uses.
  const live = new Set(modules.flatMap(m => itemsOf(m).map(i => `${m._id}:${i.key}`)));
  const ticks: { userId: unknown; moduleId: unknown; item: string }[] = await LearnDone.find({ userId: { $in: students }, moduleId: { $in: modules.map(m => m._id) } }).select("userId moduleId item").lean();
  const done = new Map<string, number>();
  for (const t of ticks) if (live.has(`${t.moduleId}:${t.item}`)) done.set(String(t.userId), (done.get(String(t.userId)) ?? 0) + 1);
  const total = live.size;
  const of = (studentId: string) => { const n = done.get(studentId) ?? 0; return { done: n, total, percent: total ? Math.round((n / total) * 100) : 0 }; };
  const average = total && students.length ? Math.round((students.reduce((sum: number, id: unknown) => sum + (done.get(String(id)) ?? 0), 0) / (students.length * total)) * 100) : 0;
  return { total, average, of };
}
