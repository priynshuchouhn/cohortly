import { describe, expect, it } from "vitest";
import { toCsv } from "./reports";
import { problemSlug } from "./leetcode";
import { attendanceState, attendanceToken, normalizeCode, similarity, verifyAttendanceToken } from "./services";

describe("attendance tokens", () => {
  it("are session-bound and reusable during their lifetime", async () => {
    const token = attendanceToken("session-1", "cohort-1", 30);
    await expect(verifyAttendanceToken(token)).resolves.toEqual({ sessionId: "session-1", cohortId: "cohort-1" });
    await expect(verifyAttendanceToken(token)).resolves.toEqual({ sessionId: "session-1", cohortId: "cohort-1" });
  });
  it("rejects an expired token", async () => {
    const token = attendanceToken("session-1", "cohort-1", -1);
    await expect(verifyAttendanceToken(token)).resolves.toBeNull();
  });
  it("rejects tampering", async () => {
    const token = attendanceToken("session-1", "cohort-1", 30);
    await expect(verifyAttendanceToken(token.slice(0, -2) + "aa")).resolves.toBeNull();
  });
});

describe("code similarity", () => {
  it("strips comments and identifier names but keeps keywords and structure", () => {
    expect(normalizeCode("// note\nconst answer = values[0]")).toBe("const v = v [ 0 ]");
    expect(normalizeCode("# note\nfor n in nums: total += n")).toBe("for v in v : v + = v");
  });
  it("scores renamed copies as identical", () => {
    expect(similarity("const sum = a + b; return sum * 2;", "const total = x + y; return total * 2;")).toBe(1);
  });
  it("scores structurally different solutions low", () => {
    const loops = "for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (a[i] + a[j] === t) return [i, j];";
    const map = "const seen = new Map(); for (const [i, x] of a.entries()) { if (seen.has(t - x)) return [seen.get(t - x), i]; seen.set(x, i); }";
    expect(similarity(loops, map)).toBeLessThan(0.4);
  });
  it("handles empty input", () => {
    expect(similarity("", "")).toBe(0);
  });
});

describe("attendance window", () => {
  const start = Date.parse("2027-01-04T10:00:00Z");
  const session = { startsAt: new Date(start), endsAt: new Date(start + 90 * 60_000) };
  it("is closed until 15 minutes before the session", () => {
    expect(attendanceState(session, start - 16 * 60_000)).toBe("NOT_OPEN");
    expect(attendanceState(session, start - 14 * 60_000)).toBe("ON_TIME");
  });
  it("marks arrivals more than 10 minutes in as late", () => {
    expect(attendanceState(session, start + 9 * 60_000)).toBe("ON_TIME");
    expect(attendanceState(session, start + 11 * 60_000)).toBe("LATE");
  });
  it("closes when the session ends", () => {
    expect(attendanceState(session, start + 91 * 60_000)).toBe("CLOSED");
  });
});

describe("csv export", () => {
  it("quotes separators and doubles embedded quotes", () => {
    expect(toCsv(["Name", "Note"], [["Rao, Maya", 'said "hi"']])).toBe('Name,Note\r\n"Rao, Maya","said ""hi"""\r\n');
  });
  it("neutralises cells a spreadsheet would run as formulas", () => {
    expect(toCsv(["A"], [["=HYPERLINK(1)"], ["-2+3"], [5], [null]])).toBe("A\r\n'=HYPERLINK(1)\r\n'-2+3\r\n5\r\n\r\n");
  });
});

describe("leetcode links", () => {
  it("extracts the problem slug from problem and submission links", () => {
    expect(problemSlug("https://leetcode.com/problems/two-sum/")).toBe("two-sum");
    expect(problemSlug("https://leetcode.com/problems/Group-Anagrams/submissions/123/")).toBe("group-anagrams");
    expect(problemSlug("https://example.com/two-sum")).toBeNull();
    expect(problemSlug(undefined)).toBeNull();
  });
});
