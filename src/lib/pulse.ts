import { z } from "zod";
import { connectDb } from "./db";
import { Pulse } from "./models";
import type { SessionUser } from "./auth";
import { forbidden } from "./http";
import { weekIndex } from "./engage";

const scale = z.coerce.number().int().min(1).max(5);
export const pulseSchema = z.object({ difficulty: scale, confidence: scale, note: z.string().trim().max(500).optional() });

/** Whether the student still owes this week's two-question check-in. */
export async function pulseDue(user: SessionUser, now = Date.now()) {
  if (user.role !== "STUDENT" || !user.cohortId) return false;
  await connectDb();
  return !(await Pulse.exists({ studentId: user.id, week: weekIndex(now) }));
}

/** One answer per student per week; answering again in the same week replaces it. */
export async function submitPulse(user: SessionUser, input: z.infer<typeof pulseSchema>, now = Date.now()) {
  if (user.role !== "STUDENT" || !user.cohortId) throw forbidden();
  await connectDb();
  await Pulse.updateOne({ studentId: user.id, week: weekIndex(now) }, { $set: { institutionId: user.institutionId, cohortId: user.cohortId, difficulty: input.difficulty, confidence: input.confidence, note: input.note || undefined } }, { upsert: true });
  return { ok: true };
}

export type PulseWeek = { week: number; label: string; count: number; difficulty: number | null; confidence: number | null };
type Row = { studentId: unknown; week: number; difficulty: number; confidence: number; note?: string };
const mean = (values: number[]) => (values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null);

/** Weekly averages for a cohort, oldest first, plus each student's latest answer. */
export async function cohortPulse(institutionId: string, cohortId: string, now = Date.now(), span = 6) {
  await connectDb();
  const current = weekIndex(now);
  const rows: Row[] = await Pulse.find({ institutionId, cohortId, week: { $gt: current - span } }).select("studentId week difficulty confidence note").lean();
  const weeks: PulseWeek[] = Array.from({ length: span }, (_, i) => {
    const week = current - span + 1 + i;
    const mine = rows.filter(r => r.week === week);
    return { week, label: week === current ? "This week" : week === current - 1 ? "Last week" : `${current - week} weeks ago`, count: mine.length, difficulty: mean(mine.map(r => r.difficulty)), confidence: mean(mine.map(r => r.confidence)) };
  });
  const latest = new Map<string, Row>();
  for (const r of [...rows].sort((a, b) => a.week - b.week)) latest.set(String(r.studentId), r);
  return { weeks, latest, current };
}
