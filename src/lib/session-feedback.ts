import { z } from "zod";
import { connectDb } from "./db";
import { HttpError, forbidden, notFound } from "./http";
import { Attendance, Session, SessionFeedback } from "./models";
import type { SessionUser } from "./auth";

export const feedbackSchema = z.object({ rating: z.coerce.number().int().min(1).max(3), note: z.string().trim().max(500).optional() });

/** The three answers, best first. The words are what the student taps. */
export const ANSWERS = [
  { rating: 3, label: "Got it", staff: "Clear" },
  { rating: 2, label: "Partly", staff: "Partly" },
  { rating: 1, label: "Lost", staff: "Lost" },
] as const;

const DAY = 86_400_000;
/** How long after a class a student can still say how it went. */
const OPEN_FOR = 7 * DAY;
/** How long the home page keeps asking. */
const ASK_FOR = 3 * DAY;

type Class = { _id: unknown; title: string; endsAt: Date; status: string };
const over = (s: Class, now: number) => s.status !== "CANCELLED" && (s.status === "COMPLETED" || s.endsAt.getTime() <= now);
/** Whether feedback can be given on this class now: it has finished, and not too long ago. */
export const feedbackOpen = (s: Class, now = Date.now()) => over(s, now) && s.endsAt.getTime() > now - OPEN_FOR;
const missed = (status?: string) => status === "ABSENT" || status === "EXCUSED";

/** The most recent class this student went to and has not rated yet, for the home page. */
export async function feedbackDue(user: SessionUser, now = Date.now()): Promise<{ id: string; title: string } | null> {
  if (user.role !== "STUDENT" || !user.cohortId) return null;
  await connectDb();
  const recent: Class[] = await Session.find({ institutionId: user.institutionId, cohortId: user.cohortId, status: { $ne: "CANCELLED" }, endsAt: { $lte: new Date(now), $gt: new Date(now - ASK_FOR) } }).select("title endsAt status").sort({ endsAt: -1 }).limit(5).lean();
  if (!recent.length) return null;
  const ids = recent.map(s => s._id);
  const [given, marks] = await Promise.all([
    SessionFeedback.find({ studentId: user.id, sessionId: { $in: ids } }).distinct("sessionId"),
    Attendance.find({ studentId: user.id, sessionId: { $in: ids } }).select("sessionId status").lean() as Promise<{ sessionId: unknown; status: string }[]>,
  ]);
  const done = new Set(given.map(String));
  const absent = new Set(marks.filter(m => missed(m.status)).map(m => String(m.sessionId)));
  const next = recent.find(s => !done.has(String(s._id)) && !absent.has(String(s._id)));
  return next ? { id: String(next._id), title: next.title } : null;
}

/** What this student answered for one class, if anything, and whether they may still answer. */
export async function myFeedback(user: SessionUser, session: Class, attendance?: string) {
  await connectDb();
  const mine = await SessionFeedback.findOne({ sessionId: session._id, studentId: user.id }).select("rating note").lean() as { rating: number; note?: string } | null;
  return { rating: mine?.rating ?? null, note: mine?.note ?? "", open: feedbackOpen(session) && !missed(attendance) };
}

/** A student says how a class went. Answering again replaces the earlier answer. */
export async function giveFeedback(user: SessionUser, sessionId: string, input: z.infer<typeof feedbackSchema>) {
  if (user.role !== "STUDENT" || !user.cohortId) throw forbidden();
  await connectDb();
  const session = await Session.findOne({ _id: sessionId, institutionId: user.institutionId, cohortId: user.cohortId }).select("title endsAt status cohortId").lean() as Class | null;
  if (!session) throw notFound("Session");
  if (!over(session, Date.now())) throw new HttpError(400, "This class has not finished yet");
  if (!feedbackOpen(session)) throw new HttpError(400, "Feedback for this class has closed");
  const mark = await Attendance.findOne({ sessionId, studentId: user.id }).select("status").lean() as { status: string } | null;
  if (missed(mark?.status)) throw new HttpError(403, "You were marked absent for this class");
  await SessionFeedback.updateOne({ sessionId, studentId: user.id }, { $set: { institutionId: user.institutionId, cohortId: user.cohortId, rating: input.rating, ...(input.note !== undefined ? { note: input.note } : {}) } }, { upsert: true });
  return { ok: true };
}

export type FeedbackTotals = { total: number; clear: number; partly: number; lost: number };
/** Enough answers, and enough of them "lost", that the class is worth a second look. */
export const didNotLand = (t?: FeedbackTotals) => Boolean(t && t.total >= 3 && t.lost / t.total >= 1 / 3);

/** Answer counts for several classes at once, for a list of sessions. */
export async function feedbackTotals(sessionIds: unknown[]): Promise<Map<string, FeedbackTotals>> {
  const out = new Map<string, FeedbackTotals>();
  if (!sessionIds.length) return out;
  await connectDb();
  const rows: { sessionId: unknown; rating: number }[] = await SessionFeedback.find({ sessionId: { $in: sessionIds } }).select("sessionId rating").lean();
  for (const r of rows) {
    const t = out.get(String(r.sessionId)) ?? { total: 0, clear: 0, partly: 0, lost: 0 };
    t.total += 1;
    t[r.rating === 3 ? "clear" : r.rating === 2 ? "partly" : "lost"] += 1;
    out.set(String(r.sessionId), t);
  }
  return out;
}

/** Everything staff see for one class: the counts, how many could have answered, and the comments without names. */
export async function sessionFeedback(sessionId: string) {
  await connectDb();
  const [totals, attended, noted] = await Promise.all([
    feedbackTotals([sessionId]),
    Attendance.countDocuments({ sessionId, status: { $in: ["PRESENT", "LATE"] } }),
    SessionFeedback.find({ sessionId, note: { $nin: [null, ""] } }).select("rating note updatedAt").sort({ updatedAt: -1 }).lean() as Promise<{ _id: unknown; rating: number; note: string }[]>,
  ]);
  return { totals: totals.get(sessionId) ?? { total: 0, clear: 0, partly: 0, lost: 0 }, attended, notes: noted.map(n => ({ id: String(n._id), rating: n.rating, note: n.note })) };
}
