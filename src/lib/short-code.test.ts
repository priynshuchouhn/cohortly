import { describe, expect, it } from "vitest";
import { shortCodeFrom } from "./short-code";

describe("cohort short codes", () => {
  const fixed = () => 0;
  it("keeps abbreviations, takes initials of longer words and the year's last two digits", () => {
    expect(shortCodeFrom("DSA Autumn 2027", fixed)).toBe("DSAA27-AA");
    expect(shortCodeFrom("Machine Learning Batch 3", fixed)).toBe("MLB3-AA");
    expect(shortCodeFrom("web dev", fixed)).toBe("WD-AA");
  });
  it("always fits the 12-character limit and falls back when the name has no letters", () => {
    expect(shortCodeFrom("A very long cohort name with many many words 2028", fixed).length).toBeLessThanOrEqual(12);
    expect(shortCodeFrom("2027", fixed)).toBe("COHORT27-AA");
    expect(shortCodeFrom("!!!", fixed)).toBe("COHORT-AA");
  });
  it("differs between calls, so similar names do not collide", () => {
    const codes = new Set(Array.from({ length: 30 }, () => shortCodeFrom("DSA Autumn 2027")));
    expect(codes.size).toBeGreaterThan(5);
  });
});

describe("short codes are stored in capitals", () => {
  it("uppercases whatever is typed, when creating and when editing", async () => {
    const { cohortSchema, cohortPatchSchema } = await import("./validation");
    expect(cohortSchema.parse({ name: "Web Dev", code: " web27-x4 ", startDate: "2027-01-01", endDate: "2027-06-01" }).code).toBe("WEB27-X4");
    expect(cohortPatchSchema.parse({ code: "dsa27b" }).code).toBe("DSA27B");
  });
});
