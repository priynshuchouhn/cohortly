import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRightLeft, CalendarCheck, ChevronLeft, CircleCheck, Crown, Layers, TrendingUp, Users } from "lucide-react";
import { TrendChart } from "@/components/analytics-charts";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort } from "@/lib/models";
import { cohortComparison } from "@/lib/reports";
import { staffCohortIds } from "@/lib/services";

export const dynamic = "force-dynamic";

const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);

export default async function CompareCohorts() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "STUDENT") redirect("/dashboard");
  await connectDb();
  const ids = await staffCohortIds(me);
  const query: Record<string, unknown> = { institutionId: me.institutionId };
  if (ids) query._id = { $in: ids };
  // The chart has eight distinguishable colours, so compare the eight most recent cohorts.
  const cohorts: { _id: unknown; name: string }[] = await Cohort.find(query).select("name").sort({ startDate: -1 }).limit(8).lean();
  const { rows, trend } = await cohortComparison(me.institutionId, cohorts);
  const best = (pick: (r: (typeof rows)[number]) => number | null) => {
    const values = rows.map(pick).filter((v): v is number => v !== null);
    return rows.length > 1 && values.length ? Math.max(...values) : null;
  };
  const top = { attendance: best(r => r.attendance), verified: best(r => r.verifiedPerStudent), approval: best(r => r.approvalRate) };
  const isTop = (value: number | null, max: number | null) => value !== null && max !== null && value === max && value > 0;
  const mark = (value: number | null, max: number | null, text: string) => (isTop(value, max) ? <span className="best"><strong>{text}</strong><Crown aria-hidden="true" /><span className="sr-only"> (highest)</span></span> : text);
  // A share (0 to 1) drawn as a bar beside its figure.
  const share = (value: number | null, max: number | null) => value === null ? <span className="muted">—</span> : (
    <span className={`marks${isTop(value, max) ? " best" : ""}`}><span className="track" aria-hidden="true"><span style={{ width: `${Math.round(value * 100)}%` }} /></span><b>{Math.round(value * 100)}</b>%{isTop(value, max) && <><Crown aria-hidden="true" /><span className="sr-only"> (highest)</span></>}</span>
  );
  const leader = (pick: (r: (typeof rows)[number]) => number | null, max: number | null) => rows.find(r => isTop(pick(r), max))?.name ?? "—";
  const students = rows.reduce((n, r) => n + r.students, 0);

  return (
    <div className="dash analytics-page compare-page">
      <header className="dash-hero">
        <div className="dash-glow" aria-hidden="true" />
        <div>
          <Link className="back-link" href="/analytics"><ChevronLeft aria-hidden="true" />Analytics</Link>
          <span className="dash-date"><ArrowRightLeft aria-hidden="true" />Compare</span>
          <h1>Compare cohorts</h1>
          <p>The same measures for each cohort, side by side.</p>
        </div>
      </header>
      {rows.length === 0 ? <div className="panel empty">No cohorts to compare yet.</div> : (
        <div className="stack">
          <ul className="stat-strip" aria-label="Summary">
            <li><span><Layers aria-hidden="true" /></span><strong>{rows.length}</strong>{rows.length === 1 ? "cohort" : "cohorts"}</li>
            <li><span><Users aria-hidden="true" /></span><strong>{students}</strong>students in all</li>
            <li><span><CalendarCheck aria-hidden="true" /></span><strong>{percent(top.attendance)}</strong>best attendance: {leader(r => r.attendance, top.attendance)}</li>
            <li><span><CircleCheck aria-hidden="true" /></span><strong>{percent(top.approval)}</strong>best approval rate: {leader(r => r.approvalRate, top.approval)}</li>
          </ul>
          <div className="table-wrap sub-table">
            <table>
              <thead><tr><th>Cohort</th><th>Students</th><th>Sessions held</th><th>Average attendance</th><th>Verified per student</th><th>Approval rate</th><th>Awaiting review</th><th>Need support</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id}>
                    <td><span className="who"><span className="avatar" aria-hidden="true">{r.name.trim().charAt(0).toUpperCase()}</span><Link className="row-link" href={`/analytics?cohort=${r.id}`}>{r.name}</Link></span></td>
                    <td>{r.students}</td>
                    <td>{r.sessions}</td>
                    <td>{share(r.attendance, top.attendance)}</td>
                    <td>{mark(r.verifiedPerStudent, top.verified, r.verifiedPerStudent.toFixed(1))}</td>
                    <td>{share(r.approvalRate, top.approval)}</td>
                    <td>{r.waiting ? <span className="score-chip mid">{r.waiting}</span> : <span className="muted">0</span>}</td>
                    <td>{r.atRisk ? <span className="score-chip low">{r.atRisk}</span> : <span className="muted">0</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 1 && <p className="metric-note" style={{ margin: 0 }}>The highest attendance, verified count and approval rate each carry a crown. Approval rate is approved submissions out of all submissions.</p>}
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><TrendingUp aria-hidden="true" /></span>Solutions approved per week</h2><span className="metric-note">Last 8 weeks</span></div>
            <TrendChart data={trend} series={rows.map(r => r.name)} />
          </section>
        </div>
      )}
    </div>
  );
}
