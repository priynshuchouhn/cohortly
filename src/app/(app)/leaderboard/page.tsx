import { PageHeader } from "@/components/page-header";
import { CohortChips, pickCohort } from "@/components/cohort-chips";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort } from "@/lib/models";
import { leaderboard } from "@/lib/reports";
import { staffCohortIds } from "@/lib/services";

export const dynamic = "force-dynamic";

export default async function Leaderboard({ searchParams }: { searchParams: Promise<{ cohort?: string }> }) {
  const me = (await currentUser())!;
  await connectDb();
  const ids = await staffCohortIds(me);
  const query: Record<string, unknown> = { institutionId: me.institutionId };
  if (ids) query._id = { $in: ids };
  const cohorts: { _id: unknown; name: string }[] = await Cohort.find(query).select("name").sort({ name: 1 }).lean();
  const cohort = pickCohort(cohorts, (await searchParams).cohort);
  const rows = cohort ? await leaderboard(me.institutionId, String(cohort._id)) : [];

  return (
    <>
      <PageHeader title="Leaderboard" subtitle={cohort ? `${cohort.name} · ranked by points from verified solutions` : "Ranked by points from verified solutions"} />
      {me.role !== "STUDENT" && <CohortChips base="/leaderboard" cohorts={cohorts} selected={cohort ? String(cohort._id) : undefined} />}
      {!cohort ? (
        <div className="panel empty">{me.role === "STUDENT" ? "You are not enrolled in a cohort yet." : "No cohorts to show yet."}</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Rank</th><th>Student</th><th>Points</th><th>Verified solutions</th><th>Sessions attended</th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.id} className={r.id === me.id ? "me" : undefined}>
                  <td className="rank">{r.rank}</td>
                  <td><strong>{r.name}</strong>{r.id === me.id && <span className="metric-note"> · you</span>}</td>
                  <td>{r.points}</td>
                  <td>{r.verified}</td>
                  <td>{r.attended}</td>
                </tr>
              )) : <tr><td colSpan={5} className="empty">No students in this cohort yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
