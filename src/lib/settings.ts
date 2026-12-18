import { cache } from "react";
import { connectDb } from "./db";
import { Institution } from "./models";

export type Criterion = { key: string; label: string; max: number };
export type Settings = {
  name: string;
  attendanceTokenSeconds: number;
  attendanceOpensBeforeMinutes: number;
  lateAfterMinutes: number;
  /** Days after a deadline during which work is still accepted, with the penalty below. 0 means a hard cutoff. */
  lateSubmissionDays: number;
  latePenaltyPercent: number;
  reminderHours: number;
  staleReviewDays: number;
  points: { easy: number; medium: number; hard: number };
  rubric: Criterion[];
};

export const DEFAULT_RUBRIC: Criterion[] = [
  { key: "correctness", label: "Correctness", max: 50 },
  { key: "complexity", label: "Complexity", max: 25 },
  { key: "clarity", label: "Clarity", max: 25 },
];
export const DEFAULT_SETTINGS: Settings = {
  name: "", attendanceTokenSeconds: 15, attendanceOpensBeforeMinutes: 15, lateAfterMinutes: 10, lateSubmissionDays: 0, latePenaltyPercent: 0,
  reminderHours: 24, staleReviewDays: 3, points: { easy: 10, medium: 20, hard: 30 }, rubric: DEFAULT_RUBRIC,
};

/** Institution settings with defaults filled in. Read once per request. */
export const getSettings = cache(async (institutionId: string): Promise<Settings> => {
  await connectDb();
  const institution = await Institution.findById(institutionId).select("name settings").lean();
  const s = institution?.settings ?? {};
  const pick = <K extends keyof Settings>(key: K) => (typeof s[key] === "number" ? s[key] : DEFAULT_SETTINGS[key]) as Settings[K];
  return {
    name: institution?.name ?? "",
    attendanceTokenSeconds: pick("attendanceTokenSeconds"), attendanceOpensBeforeMinutes: pick("attendanceOpensBeforeMinutes"), lateAfterMinutes: pick("lateAfterMinutes"),
    lateSubmissionDays: pick("lateSubmissionDays"), latePenaltyPercent: pick("latePenaltyPercent"), reminderHours: pick("reminderHours"), staleReviewDays: pick("staleReviewDays"),
    points: { easy: s.points?.easy ?? 10, medium: s.points?.medium ?? 20, hard: s.points?.hard ?? 30 },
    rubric: s.rubric?.length ? s.rubric.map((c: Criterion) => ({ key: c.key, label: c.label, max: c.max })) : DEFAULT_RUBRIC,
  };
});

export const criterionKey = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
