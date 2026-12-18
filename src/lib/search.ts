import { connectDb } from "./db";
import { Assignment, Module, Post, Practice, Session, User } from "./models";
import { peopleScope, sessionScope, staffCohortIds } from "./services";
import type { SessionUser } from "./auth";

export type Hit = { title: string; detail?: string; href: string; external?: boolean };
export type Group = { label: string; hits: Hit[] };

const PER_GROUP = 8;
const clip = (s: string | undefined, n = 120) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s || undefined);

/**
 * Looks for the words across everything the person is allowed to see, and nothing else:
 * each list is narrowed by the same rules its own page uses.
 */
export async function search(user: SessionUser, raw: string): Promise<Group[]> {
  const q = raw.trim().slice(0, 80);
  if (q.length < 2) return [];
  await connectDb();
  // Typed text is matched literally, never as a pattern.
  const like = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const inst = { institutionId: user.institutionId };
  const student = user.role === "STUDENT";
  const cohorts = await staffCohortIds(user);
  const cohort = cohorts ? { cohortId: { $in: cohorts } } : {};

  const [modules, problems, assignments, sessions, doubts, people] = await Promise.all([
    Module.find({ ...inst, ...(student ? { status: "PUBLISHED" } : {}), $or: [{ name: like }, { description: like }] }).select("name description").sort({ order: 1 }).limit(PER_GROUP).lean(),
    Practice.find({ ...inst, $or: [{ title: like }, { tags: like }] }).select("title url difficulty tags").limit(PER_GROUP).lean(),
    Assignment.find({ ...inst, ...cohort, $or: [{ title: like }, { instructions: like }] }).select("title deadline").sort({ createdAt: -1 }).limit(PER_GROUP).lean(),
    Session.find({ ...sessionScope(user), $or: [{ title: like }, { description: like }] }).select("title startsAt").sort({ startsAt: -1 }).limit(PER_GROUP).lean(),
    Post.find({ ...inst, ...cohort, parentId: null, body: like }).select("body resolvedAt").sort({ createdAt: -1 }).limit(PER_GROUP).lean(),
    student ? [] : User.find({ $and: [await peopleScope(user), { $or: [{ name: like }, { email: like }] }] }).select("name email role").sort({ name: 1 }).limit(PER_GROUP).lean(),
  ]);

  const day = (d?: Date) => (d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : undefined);
  const groups: Group[] = [
    { label: "Modules", hits: modules.map((m: { _id: unknown; name: string; description?: string }) => ({ title: m.name, detail: clip(m.description), href: `/curriculum/${m._id}` })) },
    { label: "Practice problems", hits: problems.map((p: { title: string; url?: string; difficulty: string; tags?: string[] }) => ({ title: p.title, detail: [p.difficulty.toLowerCase(), ...(p.tags ?? [])].join(" · "), href: p.url || "/curriculum", external: Boolean(p.url) })) },
    { label: "Assignments", hits: assignments.map((a: { title: string; deadline?: Date }) => ({ title: a.title, detail: a.deadline ? `Due ${day(a.deadline)}` : undefined, href: "/assignments" })) },
    { label: "Sessions", hits: sessions.map((s: { _id: unknown; title: string; startsAt: Date }) => ({ title: s.title, detail: day(s.startsAt), href: `/sessions/${s._id}` })) },
    { label: "Doubts", hits: doubts.map((d: { body: string; resolvedAt?: Date }) => ({ title: clip(d.body, 90)!, detail: d.resolvedAt ? "Resolved" : "Open", href: "/doubts" })) },
    { label: "People", hits: (people as { _id: unknown; name: string; email: string; role: string }[]).map(p => ({ title: p.name, detail: `${p.role.toLowerCase()} · ${p.email}`, href: p.role === "STUDENT" ? `/students/${p._id}` : String(p._id) === user.id ? "/profile" : p.role === "INSTRUCTOR" ? `/instructors/${p._id}` : "/instructors" })) },
  ];
  return groups.filter(g => g.hits.length);
}
