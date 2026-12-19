import Link from "next/link";
import { ActionLabel } from "@/components/action-icon";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { CohortChips, pickCohort } from "@/components/cohort-chips";
import { AttendanceChart, StatusChart } from "@/components/analytics-charts";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort } from "@/lib/models";
import { cohortReport } from "@/lib/reports";
import { cohortInsights } from "@/lib/insights";
import { cohortLearning } from "@/lib/path";
import { AttentionList, BehaviourTable, MasteryGrid, PulsePanel, RiskPill, RubricTable } from "@/components/insights";
import { cohortPulse } from "@/lib/pulse";
import { staffCohortIds } from "@/lib/services";

export const dynamic = "force-dynamic";

const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);

export default async function Analytics({ searchParams }: { searchParams: Promise<{ cohort?: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "STUDENT") redirect("/dashboard");
  await connectDb();
  const ids = await staffCohortIds(me);
  const query: Record<string, unknown> = { institutionId: me.institutionId };
  if (ids) query._id = { $in: ids };
  const cohorts: { _id: unknown; name: string }[] = await Cohort.find(query).select("name").sort({ name: 1 }).lean();
  const cohort = pickCohort(cohorts, (await searchParams).cohort);
  if (!cohort) {
    return <><PageHeader title="Program analytics" subtitle="Evidence from attendance, submissions, and verified progress" /><div className="panel empty">No cohorts to analyse yet.</div></>;
  }
  const cohortId = String(cohort._id);
  const [report, insights, learning] = await Promise.all([cohortReport(me.institutionId, cohortId), cohortInsights(me.institutionId, cohortId), cohortLearning(me.institutionId, cohortId)]);
  const riskOf = new Map(insights.students.map(s => [s.id, s.risk]));
  const pulse = await cohortPulse(me.institutionId, cohortId);
  const rank = { high: 0, watch: 1, ok: 2 };
  const rated = report.students.filter(s => s.attendanceRate !== null);
  const averageAttendance = rated.length ? rated.reduce((n, s) => n + s.attendanceRate!, 0) / rated.length : null;
  const totalSubmissions = Object.values(report.statusCounts).reduce((a, b) => a + b, 0);
  const statuses = Object.entries(report.statusCounts).map(([status, count]) => ({ status: status.toLowerCase().replaceAll("_", " "), count })).sort((a, b) => b.count - a.count);
  const sessions = report.sessions.map(s => ({ label: format(new Date(s.startsAt), "d MMM"), title: s.title, rate: s.rate }));
  const exportLink = (type: string) => `/api/export?cohort=${cohortId}&type=${type}`;

  return (
    <>
      <PageHeader
        title="Analytics"
        subtitle={`${cohort.name} · attendance, submissions, and verified progress`}
        action={
          <>
            <a className="button secondary" href={exportLink("students")} download><ActionLabel label="Students CSV" /></a>
            <a className="button secondary" href={exportLink("attendance")} download><ActionLabel label="Attendance CSV" /></a>
            <a className="button secondary" href={exportLink("submissions")} download><ActionLabel label="Submissions CSV" /></a>
          </>
        }
      />
      <CohortChips base="/analytics" cohorts={cohorts} selected={cohortId} />
      {cohorts.length > 1 && <p style={{ margin: "-6px 0 18px" }}><Link className="link" href="/analytics/compare">Compare cohorts side by side</Link></p>}
      <section className="grid metrics">
        <div className="metric"><span className="metric-label">Students</span><strong className="metric-value">{report.students.length}</strong><span className="metric-note">Active in this cohort</span></div>
        <div className="metric"><span className="metric-label">Average attendance</span><strong className="metric-value">{percent(averageAttendance)}</strong><span className="metric-note">Across {report.sessions.length} past sessions</span></div>
        <div className="metric"><span className="metric-label">Submissions</span><strong className="metric-value">{totalSubmissions}</strong><span className="metric-note">{report.statusCounts.APPROVED ?? 0} approved</span></div>
        <div className="metric"><span className="metric-label">Need support</span><strong className="metric-value">{insights.attention.length}</strong><span className="metric-note"><a className="link" href="#attention">See who and why</a></span></div>
      </section>
      <nav className="chips" aria-label="On this page"><a href="#attention">Who needs attention</a><a href="#mastery">Topic mastery</a><a href="#rubric">Rubric breakdown</a><a href="#students">All students</a></nav>
      <div className="grid" style={{ gap: 16, marginBottom: 16 }}>
        <AttentionList students={insights.attention} total={insights.students.length} />
        <MasteryGrid students={insights.students} modules={insights.modules} />
        <RubricTable students={insights.students} criteria={insights.criteria} cohort={insights.cohortRubric} />
        <BehaviourTable students={insights.students} />
        <PulsePanel weeks={pulse.weeks} notes={insights.students.filter(s => s.behaviour.pulse?.note && s.behaviour.pulse.weeksAgo <= 1).map(s => ({ name: s.name, note: s.behaviour.pulse!.note! }))} />
      </div>
      <section className="grid dashboard-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", marginBottom: 18 }}>
        <div className="panel">
          <div className="panel-head"><h2>Attendance by session</h2></div>
          {sessions.length ? <AttendanceChart data={sessions} /> : <div className="empty">No sessions have finished yet.</div>}
        </div>
        <div className="panel">
          <div className="panel-head"><h2>Submissions by status</h2></div>
          {statuses.length ? <StatusChart data={statuses} /> : <div className="empty">No submissions yet.</div>}
        </div>
      </section>
      <div className="table-wrap" id="students">
        <table>
          <thead><tr><th>Student</th><th>Attendance</th><th>Approved</th><th>Points</th><th>Awaiting review</th><th>Needs changes</th><th title="Notes, videos and practice questions the student ticked as done">Course material</th><th>How they are doing</th></tr></thead>
          <tbody>
            {report.students.length ? [...report.students].sort((a, b) => rank[riskOf.get(a.id)?.level ?? "ok"] - rank[riskOf.get(b.id)?.level ?? "ok"] || a.name.localeCompare(b.name)).map(s => (
              <tr key={s.id}>
                <td><strong><Link className="row-link" href={`/students/${s.id}`}>{s.name}</Link></strong><br /><span className="metric-note">{s.email}</span></td>
                <td>{percent(s.attendanceRate)}<span className="metric-note"> · {s.attended}/{s.sessionsHeld}</span></td>
                <td>{s.verified}</td>
                <td>{s.points}</td>
                <td>{s.waiting}</td>
                <td>{s.needsChanges}</td>
                <td>{learning.total ? <>{learning.of(s.id).percent}%<span className="metric-note"> · {learning.of(s.id).done}/{learning.total}</span></> : "—"}</td>
                <td><RiskPill level={riskOf.get(s.id)?.level ?? "ok"} /></td>
              </tr>
            )) : <tr><td colSpan={8} className="empty">No active students in this cohort.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
