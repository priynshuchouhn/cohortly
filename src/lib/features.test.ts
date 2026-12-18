import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { toICalendar } from "./calendar";
import { badgesFor, streakInfo, weeklyStreak } from "./engage";
import { masteryLevel, riskFor, rubricAverages, weakest, type RiskFacts } from "./insights";
import { youtubeId } from "./validation";
import { LEVELS, XP, dayKey, levelFor, pickDaily, xpFor } from "./fun";
import { peopleFilter, submissionFilter, withPage, pageOf } from "./listing";
import { occurrences } from "./manage";
import { submissionWindow } from "./services";
import { evaluationSchema, settingsSchema } from "./validation";

const DAY = 86_400_000;

describe("csv parsing", () => {
  it("reads headers, quoted commas, doubled quotes and CRLF", () => {
    expect(parseCsv('\uFEFFname,email\r\n"Rao, Asha",asha@x.dev\r\n"Say ""hi""",b@x.dev\r\n\r\n')).toEqual([
      { name: "Rao, Asha", email: "asha@x.dev" },
      { name: 'Say "hi"', email: "b@x.dev" },
    ]);
  });
  it("returns nothing for a header with no rows", () => expect(parseCsv("name,email\n")).toEqual([]));
});

describe("recurring sessions", () => {
  const tuesday = new Date("2027-01-05T10:00:00Z"); // a Tuesday
  it("expands Tuesdays and Thursdays for 12 weeks", () => {
    const dates = occurrences(tuesday, { weeks: 12, weekdays: [2, 4] });
    expect(dates).toHaveLength(24);
    expect(dates.every(d => [2, 4].includes(d.getUTCDay()) && d.getUTCHours() === 10)).toBe(true);
    expect(dates[0]).toEqual(tuesday);
  });
  it("skips days in the first week that fall before the start", () => {
    expect(occurrences(tuesday, { weeks: 2, weekdays: [1, 2] }).map(d => d.toISOString().slice(0, 10))).toEqual(["2027-01-05", "2027-01-11", "2027-01-12"]);
  });
  it("judges weekdays in the scheduler's timezone", () => {
    // 20:00 UTC on Tuesday is already Wednesday 01:30 in India (offset -330).
    const dates = occurrences(new Date("2027-01-05T20:00:00Z"), { weeks: 2, weekdays: [3], tzOffset: -330 });
    expect(dates.map(d => d.toISOString())).toEqual(["2027-01-05T20:00:00.000Z", "2027-01-12T20:00:00.000Z"]);
  });
  it("is a single session without repetition", () => expect(occurrences(tuesday, undefined)).toEqual([tuesday]));
});

describe("late policy", () => {
  const now = Date.now();
  const assignment = { deadline: new Date(now - DAY), extensions: [{ studentId: "ext", deadline: new Date(now + DAY) }] };
  it("closes at the deadline when late work is off", () => expect(submissionWindow(assignment, "s", 0, now)).toMatchObject({ open: false, late: true }));
  it("accepts late work inside the window", () => {
    expect(submissionWindow(assignment, "s", 2, now)).toMatchObject({ open: true, late: true });
    expect(submissionWindow({ deadline: new Date(now - 3 * DAY) }, "s", 2, now).open).toBe(false);
  });
  it("uses a student's own extension", () => expect(submissionWindow(assignment, "ext", 0, now)).toMatchObject({ open: true, late: false }));
  it("is always open with no deadline", () => expect(submissionWindow({}, "s", 0, now)).toMatchObject({ open: true, late: false }));
});

describe("streaks and badges", () => {
  const now = new Date("2027-03-10T12:00:00Z").getTime(); // a Wednesday
  it("counts consecutive weeks, allowing this week to be empty so far", () => {
    expect(weeklyStreak([new Date(now - 7 * DAY), new Date(now - 14 * DAY)], now)).toBe(2);
    // One missed week is forgiven: it bridges the streak without adding to it.
    expect(weeklyStreak([new Date(now), new Date(now - 7 * DAY), new Date(now - 21 * DAY)], now)).toBe(3);
    // Two missed weeks in a row end it.
    expect(weeklyStreak([new Date(now), new Date(now - 7 * DAY), new Date(now - 28 * DAY)], now)).toBe(2);
    expect(weeklyStreak([new Date(now - 21 * DAY)], now)).toBe(0);
    expect(weeklyStreak([], now)).toBe(0);
  });
  it("awards badges from facts", () => {
    const keys = badgesFor({ verified: 5, streak: 3, modulesComplete: ["Arrays"], attended: 4, sessionsHeld: 4, rank: 1, cohortSize: 3, reviewsDone: 3 }).map(b => b.key);
    expect(keys).toEqual(["first", "solved-5", "module-Arrays", "streak", "attendance", "top", "reviewer"]);
    expect(badgesFor({ verified: 0, streak: 1, modulesComplete: [], attended: 0, sessionsHeld: 0, rank: 1, cohortSize: 1, reviewsDone: 0 })).toEqual([]);
  });
});

describe("calendar feed", () => {
  it("escapes text, marks cancellations and uses CRLF", () => {
    const ics = toICalendar("Cohortly", [{ uid: "s-1", title: "Graphs; BFS, DFS", start: "2027-01-05T10:00:00Z", end: "2027-01-05T11:30:00Z", description: "Line one\nLine two", cancelled: true }], new Date("2027-01-01T00:00:00Z"));
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("SUMMARY:Graphs\\; BFS\\, DFS");
    expect(ics).toContain("DTSTART:20270105T100000Z");
    expect(ics).toContain("DESCRIPTION:Line one\\nLine two");
    expect(ics).toContain("STATUS:CANCELLED");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("folds long lines", () => {
    const ics = toICalendar("Cohortly", [{ uid: "s-1", title: "x".repeat(200), start: new Date(), end: new Date() }]);
    expect(ics.split("\r\n").every(line => line.length <= 75)).toBe(true);
  });
});

describe("list filters", () => {
  it("treats search text literally", () => {
    const filter = peopleFilter({ q: ".*", role: "STUDENT", status: "nonsense", cohort: "not-an-id" }) as { $and: [{ $or: [{ name: RegExp }] }]; role: string };
    expect(filter.$and[0].$or[0].name.test("anything")).toBe(false);
    expect(filter.$and[0].$or[0].name.test("a.*b")).toBe(true);
    expect(filter).not.toHaveProperty("status");
    expect(filter).not.toHaveProperty("cohortId");
  });
  it("maps the waiting status and ignores unknown ones", () => {
    expect(submissionFilter({ status: "waiting" }).status).toHaveProperty("$in");
    expect(submissionFilter({ status: "{$ne:1}" })).toEqual({});
    expect(submissionFilter({ late: "1" })).toEqual({ late: true });
  });
  it("pages safely", () => {
    expect(pageOf({ page: "-4" }).page).toBe(1);
    expect(pageOf({ page: "3" }).skip).toBe(50);
    expect(withPage({ q: "a b", page: "2" }, 3)).toBe("?q=a+b&page=3");
    expect(withPage({}, 1)).toBe("");
  });
});

describe("validation", () => {
  it("needs marks or rubric scores", () => {
    expect(evaluationSchema.safeParse({ status: "APPROVED", comments: "ok then" }).success).toBe(false);
    expect(evaluationSchema.safeParse({ status: "APPROVED", comments: "ok then", rubric: { correctness: 40 } }).success).toBe(true);
    expect(evaluationSchema.safeParse({ status: "APPROVED", comments: "ok then", marks: 80 }).success).toBe(true);
  });
  it("bounds settings", () => {
    expect(settingsSchema.safeParse({ attendanceTokenSeconds: 3 }).success).toBe(false);
    expect(settingsSchema.safeParse({ latePenaltyPercent: 101 }).success).toBe(false);
    expect(settingsSchema.safeParse({ rubric: ["Correctness 50"] }).success).toBe(false);
    expect(settingsSchema.safeParse({ rubric: ["Correctness: 50"], points: { easy: 5 } }).success).toBe(true);
  });
});

describe("streak freeze", () => {
  const DAY = 86_400_000;
  const now = Date.UTC(2026, 11, 16, 12);
  const weeksAgo = (...n: number[]) => n.map(w => new Date(now - w * 7 * DAY));
  it("forgives one missed week in four, and no more", () => {
    expect(streakInfo(weeksAgo(0, 1, 3, 4), now)).toMatchObject({ streak: 4, freezes: 1, activeThisWeek: true, freezeAvailable: false });
    // Gaps four weeks apart are both forgiven; gaps closer together are not.
    expect(streakInfo(weeksAgo(0, 2, 3, 4, 5, 7), now).streak).toBe(6);
    expect(streakInfo(weeksAgo(0, 2, 3, 5, 6), now).streak).toBe(3);
  });
  it("does not start a streak from a gap or count the freeze as a week", () => {
    expect(streakInfo(weeksAgo(2, 3), now).streak).toBe(0);
    expect(streakInfo(weeksAgo(1, 2), now)).toMatchObject({ streak: 2, activeThisWeek: false, freezeAvailable: true });
    expect(streakInfo([], now)).toMatchObject({ streak: 0, freezes: 0 });
  });
});

describe("xp and levels", () => {
  it("adds effort to points and caps discussion posts", () => {
    const base = { points: 30, attended: 2, reviewsDone: 1, dailySolves: 3, posts: 4, streak: 2 };
    expect(xpFor(base)).toBe(30 + 2 * XP.attended + XP.review + 3 * XP.daily + 4 * XP.post + 2 * XP.streakWeek);
    expect(xpFor({ ...base, posts: 500 })).toBe(xpFor({ ...base, posts: XP.postCap }));
  });
  it("maps xp to a level with progress toward the next", () => {
    expect(levelFor(0)).toMatchObject({ number: 1, name: "Newcomer", progress: 0, next: 30 });
    expect(levelFor(30)).toMatchObject({ number: 2, floor: 30 });
    expect(levelFor(55).progress).toBeCloseTo(0.5);
    expect(levelFor(1_000_000)).toMatchObject({ number: LEVELS.length, next: null, progress: 1 });
    expect(LEVELS.every((l, i) => i === 0 || l.at > LEVELS[i - 1].at)).toBe(true);
    // A course can rename levels; missing names fall back to the defaults.
    expect(levelFor(30, ["Newcomer", "Markup Maker"])).toMatchObject({ number: 2, name: "Markup Maker", nextName: "Hash Mapper" });
  });
});

describe("daily problem rotation", () => {
  const DAY = 86_400_000;
  const pool = ["a", "b", "c"];
  const cohort = "64b000000000000000000001";
  it("gives a cohort the same problem all day and the next one tomorrow", () => {
    const midnight = Date.UTC(2026, 11, 18);
    const today = pickDaily(pool, cohort, midnight);
    expect(pickDaily(pool, cohort, midnight + DAY - 1)).toBe(today);
    expect(pickDaily(pool, cohort, midnight + DAY)).toBe(pool[(pool.indexOf(today!) + 1) % 3]);
    expect(pickDaily(pool, cohort, midnight + 3 * DAY)).toBe(today);
    expect(dayKey(midnight + DAY - 1)).toBe("2026-12-18");
  });
  it("offsets cohorts and copes with an empty pool", () => {
    expect(pickDaily(pool, "64b000000000000000000002", 0)).not.toBe(pickDaily(pool, cohort, 0));
    expect(pickDaily([], cohort)).toBeNull();
  });
});

describe("student insights", () => {
  const calm: RiskFacts = { sessions: [true, true, true, true], dueProblems: 4, missedProblems: 0, daysInactive: 1, openChanges: 0, lateSubmissions: 0, marks: [80, 85, 82] };
  it("leaves a steady student alone", () => {
    expect(riskFor(calm)).toEqual({ level: "ok", score: 0, reasons: [] });
    // Nothing has happened in the cohort yet, so silence is not a warning.
    expect(riskFor({ ...calm, sessions: [], dueProblems: 0, daysInactive: null, marks: [] }).level).toBe("ok");
  });
  it("explains every flag it raises", () => {
    const risk = riskFor({ ...calm, sessions: [true, true, false, false], missedProblems: 3, daysInactive: 16 });
    expect(risk.level).toBe("high");
    expect(risk.reasons).toEqual(["missed 2 of the last 3 sessions", "3 of 4 due problems not submitted", "no activity for 16 days"]);
    expect(riskFor({ ...calm, sessions: [false, true, true, true, true, false, true, true] }).reasons).toEqual([]);
    expect(riskFor({ ...calm, sessions: [false, false, false, true, true, true] }).reasons).toEqual(["attendance at 50%"]);
  });
  it("grades the signals", () => {
    expect(riskFor({ ...calm, missedProblems: 1 })).toMatchObject({ level: "ok", score: 15 });
    expect(riskFor({ ...calm, missedProblems: 1, daysInactive: 8 }).level).toBe("watch");
    expect(riskFor({ ...calm, marks: [90, 88, 70, 60] }).reasons).toEqual(["marks down from 89 to 65"]);
    expect(riskFor({ ...calm, openChanges: 2, lateSubmissions: 2 }).reasons).toHaveLength(2);
    expect(riskFor({ ...calm, sessions: [false], dueProblems: 0, daysInactive: null }).reasons).toEqual(["attendance at 0%", "no activity yet"]);
  });
  it("places a student within a module", () => {
    expect(masteryLevel({ assigned: 0, attempted: 0, approved: 0 }, 2)).toBe("empty");
    expect(masteryLevel({ assigned: 3, attempted: 0, approved: 0 }, 2)).toBe("none");
    expect(masteryLevel({ assigned: 3, attempted: 2, approved: 0 }, 2)).toBe("attempted");
    expect(masteryLevel({ assigned: 3, attempted: 2, approved: 1 }, 2)).toBe("progress");
    expect(masteryLevel({ assigned: 3, attempted: 2, approved: 2 }, 2)).toBe("complete");
    // A module with fewer problems assigned than its target is complete when all are approved.
    expect(masteryLevel({ assigned: 1, attempted: 1, approved: 1 }, 3)).toBe("complete");
  });
  it("averages rubric scores by marks available and finds the weak spot", () => {
    const shares = rubricAverages([
      [{ key: "correctness", score: 40, max: 50 }, { key: "complexity", score: 10, max: 25 }],
      [{ key: "correctness", score: 50, max: 50 }, { key: "complexity", score: 15, max: 25 }, { key: "clarity", score: 0, max: 0 }],
    ]);
    expect(shares.correctness).toEqual({ share: 0.9, count: 2 });
    expect(shares.complexity.share).toBe(0.5);
    expect(shares.clarity).toBeUndefined();
    expect(weakest(shares)).toBe("complexity");
    expect(weakest({ a: { share: 0.8 }, b: { share: 0.75 } })).toBeNull();
    expect(weakest({ a: { share: 0.2 } })).toBeNull();
  });
});

describe("youtube links", () => {
  it("reads the video id from the usual link shapes", () => {
    for (const link of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ?t=42", "https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123",
      "https://www.youtube.com/embed/dQw4w9WgXcQ", "https://www.youtube.com/shorts/dQw4w9WgXcQ", "https://youtube.com/live/dQw4w9WgXcQ?feature=share", "  https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ ",
    ]) expect(youtubeId(link)).toBe("dQw4w9WgXcQ");
  });
  it("rejects anything that is not a YouTube video", () => {
    for (const link of ["https://vimeo.com/123456789", "https://www.youtube.com/@channel", "https://www.youtube.com/watch?v=short", "https://evil.example/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ", "javascript:alert(1)", "not a link", ""]) {
      expect(youtubeId(link)).toBeNull();
    }
  });
});

describe("behaviour maths", () => {
  it("sorts submissions by how close to the deadline they came in", async () => {
    const { timingBucket, timingProfile } = await import("./behaviour");
    const deadline = new Date("2027-03-10T18:00:00Z");
    expect(timingBucket("2027-03-08T18:00:00Z", deadline)).toBe("early");
    expect(timingBucket("2027-03-10T09:00:00Z", deadline)).toBe("lastDay");
    expect(timingBucket("2027-03-10T17:30:00Z", deadline)).toBe("lastHour");
    expect(timingBucket("2027-03-10T18:00:01Z", deadline)).toBe("late");
    expect(timingProfile(["lastHour", "lastHour", "early"])).toMatchObject({ lastHour: 2, early: 1, usual: "lastHour" });
    // Too few to call it a habit, or no clear majority.
    expect(timingProfile(["late", "late"]).usual).toBeNull();
    expect(timingProfile(["early", "lastDay", "lastHour", "late"]).usual).toBeNull();
  });
  it("scores each week and says which way activity is heading", async () => {
    const { engagementTrend } = await import("./behaviour");
    const now = Date.parse("2027-03-15T12:00:00Z"), day = 86_400_000;
    const at = (daysAgo: number, points = 20) => ({ at: now - daysAgo * day, points });
    const falling = engagementTrend([at(25), at(24), at(20), at(18), at(2)], now);
    expect(falling.weeks).toHaveLength(6);
    expect(falling.weeks.at(-1)).toBe(20);
    expect(falling.direction).toBe("down");
    expect(engagementTrend([at(1), at(2), at(9), at(20)], now).direction).toBe("up");
    expect(engagementTrend([at(1), at(16)], now).direction).toBe("steady");
    expect(engagementTrend(Array.from({ length: 9 }, () => at(1)), now).weeks.at(-1)).toBe(100);
    // Someone who joined last week has nothing to be compared with.
    expect(engagementTrend([at(1)], now, 6, now - 5 * day).direction).toBe("new");
  });
  it("pairs everyone once, with one group of three when the number is odd", async () => {
    const { pairUp } = await import("./mock");
    const even = pairUp(["a", "b", "c", "d"]);
    expect(even).toHaveLength(2);
    expect(even.flatMap(p => [p.a, p.b]).sort()).toEqual(["a", "b", "c", "d"]);
    const odd = pairUp(["a", "b", "c", "d", "e"]);
    expect(odd).toHaveLength(2);
    expect(odd.flatMap(p => [p.a, p.b, p.c]).filter(Boolean).sort()).toEqual(["a", "b", "c", "d", "e"]);
    expect(pairUp(["a"])).toEqual([]);
  });
  it("flags falling activity and low confidence as reasons", () => {
    const base = { sessions: [true, true], dueProblems: 2, missedProblems: 0, daysInactive: 1, openChanges: 0, lateSubmissions: 0, marks: [] };
    expect(riskFor(base).score).toBe(0);
    const flagged = riskFor({ ...base, trendDown: true, lowConfidence: true });
    expect(flagged.score).toBe(20);
    expect(flagged.reasons).toEqual(["activity has dropped over the last two weeks", "reported low confidence in the weekly check-in"]);
  });
});
