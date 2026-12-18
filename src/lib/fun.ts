import type { z } from "zod";
import { connectDb } from "./db";
import { DailySolve, PeerReview, Post, Practice, User } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, notFound } from "./http";
import { audit } from "./audit";
import { problemSlug } from "./leetcode";
import { courseFor, requireCourse } from "./courses";
import { leaderboard } from "./reports";
import type { practiceSchema } from "./validation";

/* ------------------------------------------------------------- XP and levels */

/** What each kind of effort is worth. Leaderboard points still come only from approved solutions. */
export const XP = { attended: 5, review: 10, daily: 5, post: 2, streakWeek: 10, postCap: 20 };

export type XpFacts = { points: number; attended: number; reviewsDone: number; dailySolves: number; posts: number; streak: number };

/** Experience rewards effort as well as results, so everyone has a way to move forward. */
export function xpFor(f: XpFacts) {
  return f.points + f.attended * XP.attended + f.reviewsDone * XP.review + f.dailySolves * XP.daily + Math.min(f.posts, XP.postCap) * XP.post + f.streak * XP.streakWeek;
}

export const LEVELS = [
  { name: "Newcomer", at: 0 },
  { name: "Array Apprentice", at: 30 },
  { name: "Hash Mapper", at: 80 },
  { name: "Pointer Pro", at: 160 },
  { name: "Window Walker", at: 280 },
  { name: "Search Specialist", at: 450 },
  { name: "Tree Climber", at: 700 },
  { name: "Graph Navigator", at: 1000 },
  { name: "DP Strategist", at: 1400 },
  { name: "Algorithm Ace", at: 2000 },
];

export type Level = { number: number; name: string; xp: number; floor: number; next: number | null; nextName: string | null; progress: number };

/** `names` lets a course rename the levels; the XP needed for each stays the same. */
export function levelFor(xp: number, names?: string[]): Level {
  const nameAt = (i: number) => names?.[i] || LEVELS[i].name;
  let index = 0;
  while (index + 1 < LEVELS.length && xp >= LEVELS[index + 1].at) index += 1;
  const floor = LEVELS[index].at, upper = LEVELS[index + 1];
  return { number: index + 1, name: nameAt(index), xp, floor, next: upper?.at ?? null, nextName: upper ? nameAt(index + 1) : null, progress: upper ? (xp - floor) / (upper.at - floor) : 1 };
}

/** XP for every student in a cohort, for the leaderboard. */
export async function cohortXp(institutionId: string, cohortId: string, streaks: Map<string, number>) {
  await connectDb();
  const board = await leaderboard(institutionId, cohortId);
  const ids = board.map(r => r.id);
  const count = async (model: typeof Post, match: Record<string, unknown>, by: string) =>
    new Map<string, number>((await model.aggregate([{ $match: match }, { $group: { _id: `$${by}`, n: { $sum: 1 } } }])).map((r: { _id: unknown; n: number }) => [String(r._id), r.n]));
  const students = (await User.find({ _id: { $in: ids } }).distinct("_id"));
  const [reviews, daily, posts] = await Promise.all([
    count(PeerReview, { reviewerId: { $in: students }, status: "DONE" }, "reviewerId"),
    count(DailySolve, { studentId: { $in: students } }, "studentId"),
    count(Post, { authorId: { $in: students } }, "authorId"),
  ]);
  return new Map(board.map(r => [r.id, xpFor({ points: r.points, attended: r.attended, reviewsDone: reviews.get(r.id) ?? 0, dailySolves: daily.get(r.id) ?? 0, posts: posts.get(r.id) ?? 0, streak: streaks.get(r.id) ?? 0 })]));
}

/* ------------------------------------------------------------- daily problem */

const DAY = 86_400_000;
/** Days are counted in UTC so everyone in a cohort gets the same problem. */
export const dayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
export const dayIndex = (now = Date.now()) => Math.floor(now / DAY);

/** Which pool entry a day lands on. Cohorts are offset from each other so they do not all get the same one. */
export function pickDaily<T>(pool: T[], cohortId: string, now = Date.now()): T | null {
  if (!pool.length) return null;
  const offset = parseInt(cohortId.slice(-4), 16) || 0;
  return pool[(dayIndex(now) + offset) % pool.length];
}

export async function dailyProblem(user: SessionUser, cohortId = user.cohortId) {
  if (!cohortId) return null;
  await connectDb();
  const course = await courseFor(user.institutionId, cohortId);
  const pool = await Practice.find({ institutionId: user.institutionId, courseId: course._id }).sort({ createdAt: 1, _id: 1 }).lean();
  const problem = pickDaily(pool as { _id: unknown; title: string; url?: string; difficulty: string }[], cohortId);
  if (!problem) return null;
  const day = dayKey();
  const [solvedBy, cohortSize, mine, account] = await Promise.all([
    DailySolve.countDocuments({ cohortId, day }),
    User.countDocuments({ institutionId: user.institutionId, cohortId, role: "STUDENT", status: "ACTIVE" }),
    user.role === "STUDENT" ? DailySolve.exists({ studentId: user.id, day }) : null,
    user.role === "STUDENT" ? User.findById(user.id).select("leetcode.recentSlugs").lean() : null,
  ]);
  const slug = problemSlug(problem.url);
  return {
    id: String(problem._id), title: problem.title, url: problem.url, difficulty: problem.difficulty, day,
    solvedBy, cohortSize, solved: Boolean(mine),
    // True when the student's synced LeetCode profile shows this problem as accepted.
    onLeetcode: Boolean(slug && account?.leetcode?.recentSlugs?.includes(slug)),
    hoursLeft: Math.max(1, Math.ceil(((dayIndex() + 1) * DAY - Date.now()) / 3_600_000)),
  };
}

/** A student marks today's problem as solved. It can only be done once a day and only for today's problem. */
export async function solveDaily(user: SessionUser) {
  const today = await dailyProblem(user);
  if (!today) throw notFound("Daily problem");
  if (today.solved) throw new HttpError(409, "You have already marked today's problem as solved");
  try {
    await DailySolve.create({ institutionId: user.institutionId, cohortId: user.cohortId, studentId: user.id, day: today.day, practiceId: today.id });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new HttpError(409, "You have already marked today's problem as solved");
    throw error;
  }
  return { ...today, solved: true, solvedBy: today.solvedBy + 1, xp: XP.daily };
}

export async function addPractice(user: SessionUser, input: z.infer<typeof practiceSchema>) {
  await connectDb();
  const course = await requireCourse(user.institutionId, input.courseId);
  const item = await Practice.create({ institutionId: user.institutionId, courseId: course._id, title: input.title, url: input.url || undefined, difficulty: input.difficulty, createdBy: user.id });
  await audit(user, { action: "practice.add", targetType: "Practice", targetId: item._id, summary: `Added daily problem "${input.title}"` });
  return item;
}

export async function removePractice(user: SessionUser, id: string) {
  await connectDb();
  const item = await Practice.findOneAndDelete({ _id: id, institutionId: user.institutionId });
  if (!item) throw notFound("Problem");
  await audit(user, { action: "practice.remove", targetType: "Practice", targetId: item._id, summary: `Removed daily problem "${item.title}"` });
}
