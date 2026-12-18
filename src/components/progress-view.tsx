import Link from "next/link";
import { Award, Flame } from "lucide-react";
import { MarksChart } from "@/components/analytics-charts";
import { LocalTime } from "@/components/date-time-input";
import { StatusPill } from "@/components/status-pill";
import type { studentProgress } from "@/lib/engage";

type Progress = NonNullable<Awaited<ReturnType<typeof studentProgress>>>;
const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);

/** One student's attendance, work and feedback. Shown to the student and to their instructors. */
export function ProgressView({ data }: { data: Progress }) {
  const { summary, badges, modules, attendance, submissions, marks } = data;
  const chart = marks.map(m => ({ label: m.at.slice(5, 10), title: m.title, marks: m.marks }));
  return (
    <>
      <section className="grid metrics">
        <div className="metric"><span className="metric-label">Attendance</span><strong className="metric-value">{percent(summary.attendanceRate)}</strong><span className="metric-note">{summary.attended} of {summary.sessionsHeld} sessions</span></div>
        <div className="metric"><span className="metric-label">Approved solutions</span><strong className="metric-value">{summary.verified}</strong><span className="metric-note">{summary.points} points</span></div>
        <div className="metric"><span className="metric-label">Cohort rank</span><strong className="metric-value">{summary.rank ? `#${summary.rank}` : "—"}</strong><span className="metric-note">{summary.cohortSize ? `of ${summary.cohortSize} students` : "Not in a cohort"}</span></div>
        <div className="metric"><span className="metric-label">Weekly streak</span><strong className="metric-value">{summary.streak}</strong><span className="metric-note">{summary.streak === 1 ? "week" : "weeks"} in a row with a submission</span></div>
      </section>

      <div className="detail-grid">
        <div className="stack">
          <section className="panel">
            <div className="panel-head"><h2>Marks over time</h2></div>
            {chart.length > 1 ? <MarksChart data={chart} /> : <p className="prose" style={{ margin: 0 }}>{chart.length === 1 ? `One evaluation so far: ${chart[0].marks}/100 for ${chart[0].title}.` : "No evaluated work yet."}</p>}
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Submissions and feedback</h2><span className="metric-note">{submissions.length} in total</span></div>
            <div className="problem-list">
              {submissions.length === 0 && <div className="empty" style={{ padding: 24 }}>Nothing submitted yet.</div>}
              {submissions.map(s => (
                <div className="problem" key={s.id} style={{ alignItems: "flex-start" }}>
                  <div>
                    <Link className="row-link" href={`/submissions/${s.id}`}>{s.problem}</Link>
                    <span className="metric-note">{s.assignment} · {s.versions} {s.versions === 1 ? "version" : "versions"} · <LocalTime value={s.updatedAt} time={false} /></span>
                    {s.feedback && <p className="prose" style={{ marginTop: 6 }}>{s.feedback}</p>}
                  </div>
                  <span className="actions" style={{ flex: "none" }}>
                    {s.late && <span className="pill grey">late</span>}
                    <StatusPill status={s.status} />
                    {typeof s.marks === "number" && <strong>{s.marks}</strong>}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
        <aside className="stack">
          <section className="panel">
            <div className="panel-head"><h2>Badges</h2></div>
            {badges.length ? (
              <div className="badges">{badges.map(b => <span className="badge-chip" key={b.key} title={b.detail}>{b.key === "streak" ? <Flame /> : <Award />}{b.label}</span>)}</div>
            ) : <p className="prose" style={{ margin: 0 }}>Badges appear for approved solutions, finished modules, weekly streaks and full attendance.</p>}
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Curriculum</h2></div>
            <div className="progress-stack">
              {modules.map(m => (
                <div className="progress-row" key={String(m._id)}>
                  <div className="progress-meta"><span>{m.name}</span><span>{m.complete ? "complete" : m.unlocked ? `${m.verified}/${m.minimumVerified}` : "locked"}</span></div>
                  <div className="track"><span style={{ width: `${Math.min(100, (m.verified / m.minimumVerified) * 100)}%` }} /></div>
                </div>
              ))}
              {modules.length === 0 && <p className="prose" style={{ margin: 0 }}>No modules yet.</p>}
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Attendance history</h2></div>
            {attendance.length ? (
              <>
                <div className="dots" aria-hidden="true">{[...attendance].reverse().map(a => <span key={a.id} className={`dot ${a.status}`} title={`${a.title}: ${a.status.toLowerCase()}`} />)}</div>
                <div className="problem-list" style={{ marginTop: 12 }}>
                  {attendance.slice(0, 12).map(a => (
                    <div className="problem" key={a.id}>
                      <div><Link className="row-link" href={`/sessions/${a.id}`}>{a.title}</Link><span className="metric-note"><LocalTime value={a.startsAt} /></span></div>
                      <span className={`pill ${a.status === "PRESENT" ? "" : a.status === "LATE" ? "amber" : a.status === "EXCUSED" ? "grey" : "red"}`}>{a.status.toLowerCase()}</span>
                    </div>
                  ))}
                </div>
                {attendance.length > 12 && <p className="metric-note" style={{ margin: "10px 0 0" }}>Showing the 12 most recent of {attendance.length} sessions.</p>}
              </>
            ) : <p className="prose" style={{ margin: 0 }}>No sessions have finished yet.</p>}
          </section>
        </aside>
      </div>
    </>
  );
}
