import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { ArrowRightLeft, BarChart3, CalendarCheck, Download, FileCheck2, Grid3x3, LifeBuoy, ListChecks, PieChart, TriangleAlert, Users } from "lucide-react";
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
    <div className="dash analytics-page">
      <header className="dash-hero">
        <div className="dash-glow" aria-hidden="true" />
        <div>
          <span className="dash-date"><BarChart3 aria-hidden="true" />Analytics</span>
          <h1>{cohort.name}</h1>
          <p>Attendance, submissions and verified progress for this cohort.</p>
        </div>
        <div className="dash-actions export-actions">
          <a className="button ghost" href={exportLink("students")} download><Download aria-hidden="true" />Students CSV</a>
          <a className="button ghost" href={exportLink("attendance")} download><Download aria-hidden="true" />Attendance CSV</a>
          <a className="button ghost" href={exportLink("submissions")} download><Download aria-hidden="true" />Submissions CSV</a>
        </div>
      </header>
      <CohortChips base="/analytics" cohorts={cohorts} selected={cohortId} />
      {cohorts.length > 1 && <p style={{ margin: "-6px 0 18px" }}><Link className="link compare-link" href="/analytics/compare"><ArrowRightLeft aria-hidden="true" />Compare cohorts side by side</Link></p>}
      <section className="grid metrics">
        <div className="metric tone-teal"><span className="metric-icon"><Users aria-hidden="true" /></span><span className="metric-label">Students</span><strong className="metric-value">{report.students.length}</strong><span className="metric-note">Active in this cohort</span></div>
        <div className="metric tone-blue"><span className="metric-icon"><CalendarCheck aria-hidden="true" /></span><span className="metric-label">Average attendance</span><strong className="metric-value">{percent(averageAttendance)}</strong><span className="metric-note">Across {report.sessions.length} past sessions</span></div>
        <div className="metric tone-violet"><span className="metric-icon"><FileCheck2 aria-hidden="true" /></span><span className="metric-label">Submissions</span><strong className="metric-value">{totalSubmissions}</strong><span className="metric-note">{report.statusCounts.APPROVED ?? 0} approved</span></div>
        <div className="metric tone-amber"><span className="metric-icon"><LifeBuoy aria-hidden="true" /></span><span className="metric-label">Need support</span><strong className="metric-value">{insights.attention.length}</strong><span className="metric-note"><a className="link" href="#attention">See who and why</a></span></div>
      </section>
      <nav className="search-jump" aria-label="On this page"><a href="#attention"><TriangleAlert aria-hidden="true" />Who needs attention</a><a href="#mastery"><Grid3x3 aria-hidden="true" />Topic mastery</a><a href="#rubric"><ListChecks aria-hidden="true" />Rubric breakdown</a><a href="#students"><Users aria-hidden="true" />All students</a></nav>
      <div className="grid" style={{ gap: 16, marginBottom: 16 }}>
        <AttentionList students={insights.attention} total={insights.students.length} />
        <MasteryGrid students={insights.students} modules={insights.modules} />
        <RubricTable students={insights.students} criteria={insights.criteria} cohort={insights.cohortRubric} />
        <BehaviourTable students={insights.students} />
        <PulsePanel weeks={pulse.weeks} notes={insights.students.filter(s => s.behaviour.pulse?.note && s.behaviour.pulse.weeksAgo <= 1).map(s => ({ name: s.name, note: s.behaviour.pulse!.note! }))} />
      </div>
      <section className="grid dashboard-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", marginBottom: 18 }}>
        <div className="panel">
          <div className="panel-head"><h2><span className="head-icon"><BarChart3 aria-hidden="true" /></span>Attendance by session</h2></div>
          {sessions.length ? <AttendanceChart data={sessions} /> : <div className="empty">No sessions have finished yet.</div>}
        </div>
        <div className="panel">
          <div className="panel-head"><h2><span className="head-icon"><PieChart aria-hidden="true" /></span>Submissions by status</h2></div>
          {statuses.length ? <StatusChart data={statuses} /> : <div className="empty">No submissions yet.</div>}
        </div>
      </section>
      <h2 className="section-title doubt-section"><Users aria-hidden="true" />All students<b className="count">{report.students.length}</b></h2>
      <div className="table-wrap sub-table people-table" id="students">
        <table>
          <thead><tr><th>Student</th><th>Attendance</th><th>Approved</th><th>Points</th><th>Awaiting review</th><th>Needs changes</th><th title="Notes, videos and practice questions the student ticked as done">Course material</th><th>How they are doing</th></tr></thead>
          <tbody>
            {report.students.length ? [...report.students].sort((a, b) => rank[riskOf.get(a.id)?.level ?? "ok"] - rank[riskOf.get(b.id)?.level ?? "ok"] || a.name.localeCompare(b.name)).map(s => (
              <tr key={s.id}>
                <td><span className="who"><span className="avatar" aria-hidden="true">{s.name.trim().charAt(0).toUpperCase()}</span><span className="who-text"><strong><Link className="row-link" href={`/students/${s.id}`}>{s.name}</Link></strong><span className="metric-note">{s.email}</span></span></span></td>
                <td>{s.attendanceRate === null ? <span className="muted">—</span> : <span className="marks"><span className="track" aria-hidden="true"><span style={{ width: `${Math.round(s.attendanceRate * 100)}%` }} /></span><b>{Math.round(s.attendanceRate * 100)}</b>%</span>}<span className="metric-note"> · {s.attended}/{s.sessionsHeld}</span></td>
                <td>{s.verified}</td>
                <td>{s.points}</td>
                <td>{s.waiting ? <span className="score-chip mid">{s.waiting}</span> : <span className="muted">0</span>}</td>
                <td>{s.needsChanges ? <span className="score-chip low">{s.needsChanges}</span> : <span className="muted">0</span>}</td>
                <td>{learning.total ? <><span className="marks"><span className="track learn" aria-hidden="true"><span style={{ width: `${learning.of(s.id).percent}%` }} /></span><b>{learning.of(s.id).percent}</b>%</span><span className="metric-note"> · {learning.of(s.id).done}/{learning.total}</span></> : "—"}</td>
                <td><RiskPill level={riskOf.get(s.id)?.level ?? "ok"} /></td>
              </tr>
            )) : <tr><td colSpan={8} className="empty">No active students in this cohort.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
