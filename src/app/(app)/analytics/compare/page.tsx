import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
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
  const mark = (value: number | null, max: number | null, text: string) => (value !== null && max !== null && value === max && value > 0 ? <strong>{text}</strong> : text);

  return (
    <>
      <PageHeader title="Compare cohorts" subtitle="The same measures for each cohort, side by side" back={{ href: "/analytics", label: "Analytics" }} />
      {rows.length === 0 ? <div className="panel empty">No cohorts to compare yet.</div> : (
        <div className="stack">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Cohort</th><th>Students</th><th>Sessions held</th><th>Average attendance</th><th>Verified per student</th><th>Approval rate</th><th>Awaiting review</th><th>Need support</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id}>
                    <td><Link className="row-link" href={`/analytics?cohort=${r.id}`}>{r.name}</Link></td>
                    <td>{r.students}</td>
                    <td>{r.sessions}</td>
                    <td>{mark(r.attendance, top.attendance, percent(r.attendance))}</td>
                    <td>{mark(r.verifiedPerStudent, top.verified, r.verifiedPerStudent.toFixed(1))}</td>
                    <td>{mark(r.approvalRate, top.approval, percent(r.approvalRate))}</td>
                    <td>{r.waiting}</td>
                    <td>{r.atRisk ? <span className="pill amber">{r.atRisk}</span> : 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 1 && <p className="metric-note" style={{ margin: 0 }}>The highest value in each column is in bold. Approval rate is approved submissions out of all submissions.</p>}
          <section className="panel">
            <div className="panel-head"><h2>Solutions approved per week</h2><span className="metric-note">Last 8 weeks</span></div>
            <TrendChart data={trend} series={rows.map(r => r.name)} />
          </section>
        </div>
      )}
    </>
  );
}
