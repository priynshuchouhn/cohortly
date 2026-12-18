import { z } from "zod";
import { connectDb } from "./db";
import { MockRound, User } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, forbidden, notFound } from "./http";
import { audit } from "./audit";
import { requireCohortAccess } from "./manage";
import { notify } from "./notify";
import { staffCohortIds } from "./services";
import { objectId } from "./validation";

export const mockRoundSchema = z.object({ cohortId: objectId, title: z.string().trim().min(3).max(120), dueAt: z.coerce.date().optional(), notes: z.string().trim().max(2000).optional() });
const rating = z.coerce.number().int().min(1).max(5);
export const mockFeedbackSchema = z.object({ to: objectId, problemSolving: rating, communication: rating, code: rating, comment: z.string().trim().min(3).max(2000) });

/** Random pairs. With an odd number, the last group has three people who rotate. */
export function pairUp(ids: string[], random: () => number = Math.random) {
  const pool = [...ids];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const pairs: { a: string; b: string; c?: string }[] = [];
  for (let i = 0; i + 1 < pool.length; i += 2) pairs.push({ a: pool[i], b: pool[i + 1] });
  if (pool.length % 2 === 1 && pairs.length) pairs[pairs.length - 1].c = pool[pool.length - 1];
  return pairs;
}

export async function createRound(user: SessionUser, input: z.infer<typeof mockRoundSchema>) {
  await connectDb();
  await requireCohortAccess(user, input.cohortId);
  const students = (await User.find({ institutionId: user.institutionId, cohortId: input.cohortId, role: "STUDENT", status: "ACTIVE" }).distinct("_id")).map(String);
  if (students.length < 2) throw new HttpError(400, "A round needs at least two active students in the cohort");
  const round = await MockRound.create({ ...input, institutionId: user.institutionId, createdBy: user.id, pairs: pairUp(students), feedback: [] });
  await notify(students, { type: "MOCK", title: `Mock interview: ${input.title}`, message: "You have been paired with a classmate. Interview each other, then leave feedback.", link: "/mocks" });
  await audit(user, { action: "mock.create", targetType: "MockRound", targetId: round._id, summary: `Started mock interview round "${input.title}" (${round.pairs.length} groups)` });
  return round;
}

export async function removeRound(user: SessionUser, id: string) {
  await connectDb();
  const round = await MockRound.findOne({ _id: id, institutionId: user.institutionId });
  if (!round) throw notFound("Round");
  await requireCohortAccess(user, round.cohortId);
  await round.deleteOne();
  await audit(user, { action: "mock.remove", targetType: "MockRound", targetId: round._id, summary: `Deleted mock interview round "${round.title}"` });
}

const members = (p: { a?: unknown; b?: unknown; c?: unknown }) => [p.a, p.b, p.c].filter(Boolean).map(String);

/** Feedback for an interview partner. Sending it again replaces the earlier version. */
export async function giveFeedback(user: SessionUser, roundId: string, input: z.infer<typeof mockFeedbackSchema>) {
  if (user.role !== "STUDENT") throw forbidden();
  await connectDb();
  const round = await MockRound.findOne({ _id: roundId, institutionId: user.institutionId, cohortId: user.cohortId ?? null });
  if (!round) throw notFound("Round");
  const group = round.pairs.map(members).find((g: string[]) => g.includes(user.id));
  if (!group || !group.includes(input.to) || input.to === user.id) throw new HttpError(400, "You can only leave feedback for your own interview partner");
  round.feedback = round.feedback.filter((f: { from: unknown; to: unknown }) => !(String(f.from) === user.id && String(f.to) === input.to));
  round.feedback.push({ from: user.id, ...input, at: new Date() });
  await round.save();
  await notify([input.to], { type: "MOCK", title: "You have mock interview feedback", message: round.title, link: "/mocks" });
  return { ok: true };
}

export type MockView = {
  id: string; title: string; notes?: string; dueAt?: string; cohort?: string; createdAt: string;
  groups: { members: { id: string; name: string }[] }[];
  feedback: { from: string; to: string; problemSolving: number; communication: number; code: number; comment: string }[];
  expected: number;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- lean documents from loosely typed models */
/** Rounds a person can see. Students get only their own group and the feedback they gave or received. */
export async function roundsFor(user: SessionUser): Promise<MockView[]> {
  await connectDb();
  const student = user.role === "STUDENT";
  const cohorts = student ? null : await staffCohortIds(user);
  const where: Record<string, unknown> = { institutionId: user.institutionId };
  if (student) where.cohortId = user.cohortId ?? null; else if (cohorts) where.cohortId = { $in: cohorts };
  const rounds: any[] = await MockRound.find(where).populate("cohortId", "name").sort({ createdAt: -1 }).limit(30).lean();
  const names = new Map<string, string>((await User.find({ _id: { $in: rounds.flatMap(r => r.pairs.flatMap(members)) } }).select("name").lean()).map((u: any) => [String(u._id), u.name]));
  return rounds.map(r => {
    const groups: string[][] = r.pairs.map(members).filter((g: string[]) => !student || g.includes(user.id));
    return {
      id: String(r._id), title: r.title, notes: r.notes, dueAt: r.dueAt ? new Date(r.dueAt).toISOString() : undefined, cohort: r.cohortId?.name, createdAt: new Date(r.createdAt).toISOString(),
      groups: groups.map(g => ({ members: g.map(id => ({ id, name: names.get(id) ?? "Student" })) })),
      feedback: (r.feedback ?? []).filter((f: any) => !student || String(f.from) === user.id || String(f.to) === user.id).map((f: any) => ({ from: String(f.from), to: String(f.to), problemSolving: f.problemSolving, communication: f.communication, code: f.code, comment: f.comment })),
      // Everyone gives feedback to each other person in their group.
      expected: groups.reduce((n, g) => n + g.length * (g.length - 1), 0),
    };
  }).filter(r => !student || r.groups.length);
}
/* eslint-enable @typescript-eslint/no-explicit-any */
