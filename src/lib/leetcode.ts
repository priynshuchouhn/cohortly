import { connectDb } from "./db";
import { User } from "./models";

const QUERY = `query cohortlySync($username: String!) {
  matchedUser(username: $username) { submitStatsGlobal { acSubmissionNum { difficulty count } } }
  recentAcSubmissionList(username: $username, limit: 50) { titleSlug timestamp }
}`;

export type LeetcodeProfile = { easy: number; medium: number; hard: number; recentSlugs: string[] };

/** The slug in a LeetCode problem or submission link, e.g. "two-sum". */
export function problemSlug(url?: string | null) {
  return url?.match(/leetcode\.com\/problems\/([a-z0-9-]+)/i)?.[1]?.toLowerCase() ?? null;
}

/**
 * Reads a public profile from LeetCode's GraphQL endpoint. This endpoint is not a documented
 * API, so every failure is reported as an error string rather than thrown into core workflows.
 */
export async function fetchLeetcodeProfile(username: string): Promise<LeetcodeProfile> {
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(username)) throw new Error("Invalid LeetCode username");
  const response = await fetch(process.env.LEETCODE_GRAPHQL_URL || "https://leetcode.com/graphql", {
    method: "POST",
    headers: { "content-type": "application/json", referer: "https://leetcode.com" },
    body: JSON.stringify({ query: QUERY, variables: { username } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`LeetCode responded with ${response.status}`);
  const { data } = await response.json();
  if (!data?.matchedUser) throw new Error("No LeetCode profile with this username");
  const counts: Record<string, number> = {};
  for (const row of data.matchedUser.submitStatsGlobal?.acSubmissionNum ?? []) counts[row.difficulty] = row.count;
  return {
    easy: counts.Easy ?? 0, medium: counts.Medium ?? 0, hard: counts.Hard ?? 0,
    recentSlugs: (data.recentAcSubmissionList ?? []).map((s: { titleSlug: string }) => s.titleSlug),
  };
}

/** Refreshes every matching user in turn, with a pause between requests to stay polite. */
export async function syncLeetcode(query: Record<string, unknown>) {
  await connectDb();
  const users = await User.find({ ...query, status: "ACTIVE", leetcodeUsername: { $nin: [null, ""] } }).select("leetcodeUsername");
  let synced = 0, failed = 0;
  for (const user of users) {
    try {
      const profile = await fetchLeetcodeProfile(user.leetcodeUsername);
      await User.updateOne({ _id: user._id }, { leetcode: { ...profile, syncedAt: new Date() } });
      synced += 1;
    } catch (error) {
      await User.updateOne({ _id: user._id }, { "leetcode.error": error instanceof Error ? error.message : "Sync failed", "leetcode.syncedAt": new Date() });
      failed += 1;
    }
    if (users.length > 1) await new Promise(resolve => setTimeout(resolve, 400));
  }
  return { synced, failed };
}
