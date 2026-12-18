import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { toICalendar } from "./calendar";
import { badgesFor, weeklyStreak } from "./engage";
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
    expect(weeklyStreak([new Date(now), new Date(now - 7 * DAY), new Date(now - 21 * DAY)], now)).toBe(2);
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
