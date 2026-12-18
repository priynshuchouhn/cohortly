import { PageHeader } from "@/components/page-header";
import { CohortChips, pickCohort } from "@/components/cohort-chips";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort } from "@/lib/models";
import Link from "next/link";
import { Flame } from "lucide-react";
import { leaderboard } from "@/lib/reports";
import { cohortStreaks } from "@/lib/engage";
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
  const [rows, streaks] = cohort ? await Promise.all([leaderboard(me.institutionId, String(cohort._id)), cohortStreaks(me.institutionId, String(cohort._id))]) : [[], new Map<string, number>()];
  const staff = me.role !== "STUDENT";

  return (
    <>
      <PageHeader title="Leaderboard" subtitle={cohort ? `${cohort.name} · points come from solutions your instructor has approved` : "Points come from approved solutions"} />
      {me.role !== "STUDENT" && <CohortChips base="/leaderboard" cohorts={cohorts} selected={cohort ? String(cohort._id) : undefined} />}
      {!cohort ? (
        <div className="panel empty">{me.role === "STUDENT" ? "You are not enrolled in a cohort yet." : "No cohorts to show yet."}</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Rank</th><th>Student</th><th>Points</th><th>Approved solutions</th><th>Sessions attended</th><th>Weekly streak</th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.id} className={r.id === me.id ? "me" : undefined}>
                  <td className="rank">{r.rank}</td>
                  <td><strong>{staff ? <Link className="row-link" href={`/students/${r.id}`}>{r.name}</Link> : r.name}</strong>{r.id === me.id && <span className="metric-note"> · you</span>}</td>
                  <td>{r.points}</td>
                  <td>{r.verified}</td>
                  <td>{r.attended}</td>
                  <td>{(streaks.get(r.id) ?? 0) >= 2 ? <span className="badge-chip"><Flame />{streaks.get(r.id)} weeks</span> : (streaks.get(r.id) ?? 0) === 1 ? "1 week" : "—"}</td>
                </tr>
              )) : <tr><td colSpan={6} className="empty">No students in this cohort yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
