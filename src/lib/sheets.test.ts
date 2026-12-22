import { describe, expect, it } from "vitest";
import { parseProblems } from "./sheets";

describe("parseProblems", () => {
  it("reads title, link and difficulty in any order", () => {
    const { problems, skipped } = parseProblems("Two Sum | https://leetcode.com/problems/two-sum/ | Easy\nhard | Word Ladder\n3. Valid Parentheses, https://leetcode.com/problems/valid-parentheses/, easy");
    expect(skipped).toBe(0);
    expect(problems).toEqual([
      { title: "Two Sum", url: "https://leetcode.com/problems/two-sum/", difficulty: "EASY" },
      { title: "Word Ladder", url: undefined, difficulty: "HARD" },
      { title: "Valid Parentheses", url: "https://leetcode.com/problems/valid-parentheses/", difficulty: "EASY" },
    ]);
  });

  it("names a problem from a bare link and defaults to medium", () => {
    expect(parseProblems("https://leetcode.com/problems/longest-consecutive-sequence/description/").problems).toEqual([
      { title: "Longest Consecutive Sequence", url: "https://leetcode.com/problems/longest-consecutive-sequence/description/", difficulty: "MEDIUM" },
    ]);
  });

  it("keeps commas inside a title and skips lines with nothing usable", () => {
    const { problems, skipped } = parseProblems("Best Time to Buy, Sell Stock | medium\n\n|\neasy");
    expect(problems).toEqual([{ title: "Best Time to Buy, Sell Stock", url: undefined, difficulty: "MEDIUM" }]);
    expect(skipped).toBe(2);
  });
});

import { presetProblems } from "./sheet-presets";

describe("ready-made sheets", () => {
  it("has 75 and 150 distinct problems, every one with a topic and a link", () => {
    for (const [key, size] of [["blind75", 75], ["neetcode150", 150]] as const) {
      const problems = presetProblems(key);
      expect(problems).toHaveLength(size);
      expect(new Set(problems.map(p => p.url)).size).toBe(size);
      expect(problems.every(p => p.title && p.topic && /^https:\/\//.test(p.url) && ["EASY", "MEDIUM", "HARD"].includes(p.difficulty))).toBe(true);
    }
  });

  it("has the DSA Patterns sheet with distinct problems in topic groups", () => {
    const problems = presetProblems("dsaPatterns");
    expect(problems).toHaveLength(620);
    expect(new Set(problems.map(p => p.url)).size).toBe(620);
    expect(new Set(problems.map(p => p.topic)).size).toBe(47);
    expect(problems.every(p => p.title && p.topic && /^https:\/\//.test(p.url) && ["EASY", "MEDIUM", "HARD"].includes(p.difficulty))).toBe(true);
    expect(problems[0]).toMatchObject({ title: "Two Sum II - Input Array Is Sorted", topic: "Array: Two Pointer", difficulty: "MEDIUM" });
  });

  it("keeps Blind 75 inside NeetCode 150", () => {
    const all = new Set(presetProblems("neetcode150").map(p => p.url));
    expect(presetProblems("blind75").every(p => all.has(p.url))).toBe(true);
  });
});
