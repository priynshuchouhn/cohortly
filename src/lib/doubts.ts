import { connectDb } from "./db";
import { Assignment, Post, Session, User } from "./models";
import type { SessionUser } from "./auth";
import { forbidden, notFound } from "./http";
import { staffCohortIds } from "./services";

export type Doubt = {
  id: string; body: string; author: string; mine: boolean; createdAt: string; cohort?: string;
  target: { type: "ASSIGNMENT" | "SESSION"; id: string; title: string; link: string };
  replies: { id: string; body: string; author: string; staff: boolean; createdAt: string }[];
  answered: boolean; resolved: boolean; open: boolean;
};

async function scope(user: SessionUser) {
  if (user.role === "STUDENT") return { institutionId: user.institutionId, cohortId: user.cohortId ?? null };
  const cohorts = await staffCohortIds(user);
  return { institutionId: user.institutionId, ...(cohorts ? { cohortId: { $in: cohorts } } : {}) };
}

/* eslint-disable @typescript-eslint/no-explicit-any -- lean documents from loosely typed models */
/** Questions students have asked on assignments and sessions. Open ones (no staff answer, not marked resolved) come first. */
export async function listDoubts(user: SessionUser, limit = 80): Promise<Doubt[]> {
  await connectDb();
  const where = await scope(user);
  const students = await User.find({ institutionId: user.institutionId, role: "STUDENT" }).distinct("_id");
  const roots: any[] = await Post.find({ ...where, parentId: { $exists: false }, authorId: { $in: students } }).populate("authorId", "name").populate("cohortId", "name").sort({ createdAt: -1 }).limit(limit).lean();
  if (!roots.length) return [];
  const replies: any[] = await Post.find({ parentId: { $in: roots.map(r => r._id) } }).populate("authorId", "name role").sort({ createdAt: 1 }).lean();
  const ids = (type: string) => roots.filter(r => r.targetType === type).map(r => r.targetId);
  const [assignments, sessions]: any[][] = await Promise.all([Assignment.find({ _id: { $in: ids("ASSIGNMENT") } }).select("title").lean(), Session.find({ _id: { $in: ids("SESSION") } }).select("title").lean()]);
  const titles = new Map<string, string>([...assignments, ...sessions].map(t => [String(t._id), t.title]));
  return roots.map(r => {
    const mine = replies.filter(x => String(x.parentId) === String(r._id));
    const answered = mine.some(x => x.authorId?.role && x.authorId.role !== "STUDENT");
    const resolved = Boolean(r.resolvedAt);
    return {
      id: String(r._id), body: r.body, author: r.authorId?.name ?? "Student", mine: String(r.authorId?._id) === user.id, createdAt: new Date(r.createdAt).toISOString(), cohort: r.cohortId?.name,
      target: { type: r.targetType, id: String(r.targetId), title: titles.get(String(r.targetId)) ?? "Removed", link: `/${r.targetType === "ASSIGNMENT" ? "assignments" : "sessions"}/${r.targetId}` },
      replies: mine.map(x => ({ id: String(x._id), body: x.body, author: x.authorId?.name ?? "Someone", staff: x.authorId?.role !== "STUDENT", createdAt: new Date(x.createdAt).toISOString() })),
      answered, resolved, open: !answered && !resolved,
    };
  }).sort((a, b) => Number(b.open) - Number(a.open) || b.createdAt.localeCompare(a.createdAt));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function openDoubtCount(user: SessionUser) {
  return (await listDoubts(user, 200)).filter(d => d.open).length;
}

/** The student who asked, or staff of that cohort, can mark a question resolved or reopen it. */
export async function resolveDoubt(user: SessionUser, id: string, resolved: boolean) {
  await connectDb();
  const post = await Post.findOne({ _id: id, ...(await scope(user)), parentId: { $exists: false } });
  if (!post) throw notFound("Question");
  if (user.role === "STUDENT" && String(post.authorId) !== user.id) throw forbidden();
  post.set("resolvedAt", resolved ? new Date() : undefined);
  await post.save();
  return { resolved };
}
