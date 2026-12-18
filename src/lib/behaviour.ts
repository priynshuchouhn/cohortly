import { connectDb } from "./db";
import { Activity, HintUse } from "./models";

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

/* ----------------------------------------------------------------- timing */

export type TimingBucket = "early" | "lastDay" | "lastHour" | "late";
export type Timing = Record<TimingBucket, number> & { usual: TimingBucket | null };

/** Where a first submission landed relative to its deadline. */
export function timingBucket(submittedAt: Date | string | number, deadline: Date | string | number): TimingBucket {
  const gap = new Date(deadline).getTime() - new Date(submittedAt).getTime();
  if (gap < 0) return "late";
  if (gap <= HOUR) return "lastHour";
  if (gap <= 24 * HOUR) return "lastDay";
  return "early";
}

/** Counts per bucket, and the habit if one bucket holds at least half of three or more submissions. */
export function timingProfile(buckets: TimingBucket[]): Timing {
  const counts = { early: 0, lastDay: 0, lastHour: 0, late: 0 };
  for (const b of buckets) counts[b] += 1;
  const top = (Object.keys(counts) as TimingBucket[]).sort((a, b) => counts[b] - counts[a])[0];
  return { ...counts, usual: buckets.length >= 3 && counts[top] * 2 >= buckets.length ? top : null };
}

export const TIMING_LABEL: Record<TimingBucket, string> = { early: "Early", lastDay: "Last day", lastHour: "Last hour", late: "Late" };

/* ------------------------------------------------------------------ trend */

export type Trend = { weeks: number[]; direction: "up" | "down" | "steady" | "new" };

/** Points an action is worth towards the weekly engagement score (capped at 100). */
export const ENGAGEMENT_POINTS = { attended: 20, submission: 15, daily: 5, quiz: 10, revision: 5 } as const;

/**
 * A 0 to 100 score for each of the last `span` weeks, oldest first, from when things happened.
 * Direction compares the latest two weeks with the two before them.
 */
export function engagementTrend(events: { at: number; points: number }[], now = Date.now(), span = 6, since = 0): Trend {
  const weeks = Array.from({ length: span }, () => 0);
  for (const e of events) {
    const back = Math.floor((now - e.at) / WEEK);
    if (back >= 0 && back < span) weeks[span - 1 - back] += e.points;
  }
  const capped = weeks.map(w => Math.min(100, w));
  // Someone who joined within the last two weeks has no "before" to compare with.
  if (now - since < 2 * WEEK) return { weeks: capped, direction: "new" };
  const recent = capped[span - 1] + capped[span - 2];
  const before = capped[span - 3] + capped[span - 4];
  const direction = recent >= before + 20 ? "up" : recent + 20 <= before ? "down" : "steady";
  return { weeks: capped, direction };
}

/* ----------------------------------------------------------------- effort */

/** How long a duration reads to a person. */
export function span(ms: number) {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "under a minute";
  if (minutes < 90) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours} h`;
  return `${Math.round(hours / 24)} days`;
}

/** What it took one student to get one problem in: when they first opened it, hints revealed, attempts. */
export async function effortFor(studentId: unknown, assignmentId: unknown, problemId: unknown, versions: { submittedAt: Date | string }[]) {
  await connectDb();
  const [opened, hints] = await Promise.all([
    Activity.findOne({ userId: studentId, type: "PROBLEM_OPEN", refId: `${assignmentId}:${problemId}` }).select("at").lean(),
    HintUse.findOne({ studentId, assignmentId, problemId }).select("count").lean(),
  ]);
  const first = versions[0] ? new Date(versions[0].submittedAt).getTime() : null;
  const openedAt = opened ? new Date(opened.at).getTime() : null;
  return { attempts: versions.length, hints: hints?.count ?? 0, openToSubmit: first !== null && openedAt !== null && first >= openedAt ? first - openedAt : null };
}

/* --------------------------------------------------------- material usage */

/** For one module: how many of the given students opened it, and how many opened each note, video or practice question. */
export async function materialUsage(institutionId: string, moduleId: string, studentIds: unknown[]) {
  await connectDb();
  const rows: { userId: unknown; type: string; refId?: string }[] = await Activity.find({ institutionId, userId: { $in: studentIds }, type: { $in: ["MODULE_VIEW", "MATERIAL_OPEN"] }, refId: new RegExp(`^${moduleId}`) }).select("userId type refId").lean();
  const viewers = new Set(rows.filter(r => r.type === "MODULE_VIEW").map(r => String(r.userId)));
  const items = new Map<string, Set<string>>();
  for (const r of rows.filter(x => x.type === "MATERIAL_OPEN" && x.refId)) {
    const key = r.refId!.slice(moduleId.length + 1);
    items.set(key, (items.get(key) ?? new Set()).add(String(r.userId)));
  }
  return { students: studentIds.length, viewed: viewers.size, opened: (key: string) => items.get(key)?.size ?? 0 };
}
