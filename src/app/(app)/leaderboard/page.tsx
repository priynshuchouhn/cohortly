import { redirect } from "next/navigation";
import { CohortChips, pickCohort } from "@/components/cohort-chips";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort } from "@/lib/models";
import Link from "next/link";
import { CircleCheck, Crown, Flame, Medal, Star, Trophy, Users } from "lucide-react";
import { leaderboard } from "@/lib/reports";
import { cohortStreaks } from "@/lib/engage";
import { cohortXp, levelFor } from "@/lib/fun";
import { courseFor } from "@/lib/courses";
import { staffCohortIds } from "@/lib/services";

export const dynamic = "force-dynamic";

export default async function Leaderboard({ searchParams }: { searchParams: Promise<{ cohort?: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  await connectDb();
  const ids = await staffCohortIds(me);
  const query: Record<string, unknown> = { institutionId: me.institutionId };
  if (ids) query._id = { $in: ids };
  const cohorts: { _id: unknown; name: string }[] = await Cohort.find(query).select("name").sort({ name: 1 }).lean();
  const cohort = pickCohort(cohorts, (await searchParams).cohort);
  const [rows, streaks] = cohort ? await Promise.all([leaderboard(me.institutionId, String(cohort._id)), cohortStreaks(me.institutionId, String(cohort._id))]) : [[], new Map<string, number>()];
  const staff = me.role !== "STUDENT";
  const levelNames = cohort ? (await courseFor(me.institutionId, cohort._id)).levelNames : undefined;
  const xp = cohort ? await cohortXp(me.institutionId, String(cohort._id), streaks) : new Map<string, number>();

  const top = Math.max(1, ...rows.map(r => r.points));
  // The podium shows second, first, third, so the leader stands in the middle.
  const podium = rows.length >= 3 ? [rows[1], rows[0], rows[2]] : [];
  const mine = rows.find(r => r.id === me.id);
  const initial = (name: string) => name.trim().charAt(0).toUpperCase();

  return (
    <div className="dash leaderboard-page">
      <header className="dash-hero">
        <div className="dash-glow" aria-hidden="true" />
        <div>
          <span className="dash-date"><Trophy aria-hidden="true" />Leaderboard</span>
          <h1>{cohort ? cohort.name : "Leaderboard"}</h1>
          <p>Points come from solutions your instructor has approved.</p>
        </div>
        {cohort && (
          <ul className="dash-chips">
            <li><Users aria-hidden="true" />{rows.length} {rows.length === 1 ? "student" : "students"}</li>
            {mine && <li><Star aria-hidden="true" />You are #{mine.rank} with {mine.points} points</li>}
          </ul>
        )}
      </header>
      {me.role !== "STUDENT" && <CohortChips base="/leaderboard" cohorts={cohorts} selected={cohort ? String(cohort._id) : undefined} />}
      {!cohort ? (
        <div className="panel empty">{me.role === "STUDENT" ? "You are not enrolled in a cohort yet." : "No cohorts to show yet."}</div>
      ) : (
        <>
        {podium.length > 0 && (
          <ol className="podium" aria-label="Top three">
            {podium.map(r => (
              <li key={r.id} className={`place-${r.rank}${r.id === me.id ? " me" : ""}`}>
                <span className="podium-avatar" aria-hidden="true">{r.rank === 1 && <Crown />}{initial(r.name)}</span>
                <strong>{staff ? <Link className="row-link" href={`/students/${r.id}`}>{r.name}</Link> : r.name}{r.id === me.id && <span className="metric-note"> · you</span>}</strong>
                <span className="podium-points"><b>{r.points}</b> points</span>
                <span className="podium-meta"><CircleCheck aria-hidden="true" />{r.verified} approved{(streaks.get(r.id) ?? 0) >= 2 && <><Flame aria-hidden="true" />{streaks.get(r.id)} weeks</>}</span>
                <span className="podium-step"><Medal aria-hidden="true" />{r.rank}<span className="sr-only"> place</span></span>
              </li>
            ))}
          </ol>
        )}
        <div className="table-wrap sub-table board-table">
          <table>
            <thead><tr><th>Rank</th><th>Student</th><th>Level</th><th>Points</th><th>Approved solutions</th><th>Sessions attended</th><th>Weekly streak</th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.id} className={r.id === me.id ? "me" : undefined}>
                  <td className="rank"><span className={`rank-badge${r.rank <= 3 ? ` place-${r.rank}` : ""}`}>{r.rank}</span></td>
                  <td><span className="who"><span className="avatar" aria-hidden="true">{initial(r.name)}</span><strong>{staff ? <Link className="row-link" href={`/students/${r.id}`}>{r.name}</Link> : r.name}</strong>{r.id === me.id && <b className="staff-tag">you</b>}</span></td>
                  <td><span className="level-chip" title={`${xp.get(r.id) ?? 0} XP`}><b>{levelFor(xp.get(r.id) ?? 0, levelNames).number}</b>{levelFor(xp.get(r.id) ?? 0, levelNames).name}</span></td>
                  <td><span className="marks"><span className="track" aria-hidden="true"><span style={{ width: `${Math.round((r.points / top) * 100)}%` }} /></span><b>{r.points}</b></span></td>
                  <td>{r.verified}</td>
                  <td>{r.attended}</td>
                  <td>{(streaks.get(r.id) ?? 0) >= 2 ? <span className="badge-chip"><Flame />{streaks.get(r.id)} weeks</span> : (streaks.get(r.id) ?? 0) === 1 ? "1 week" : "—"}</td>
                </tr>
              )) : <tr><td colSpan={7} className="empty">No students in this cohort yet.</td></tr>}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}
