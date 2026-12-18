import { format } from "date-fns";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { eligibility, staffDashboard, studentDashboard } from "@/lib/services";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";

type Upcoming = { _id: string; title: string; startsAt: string; location?: string; cohortId?: { name?: string } };
type ModuleState = { _id: unknown; name: string; verified: number; minimumVerified: number; unlocked: boolean; complete: boolean; remaining: number };

function Metric({ label, value, note }: { label: string; value: React.ReactNode; note: string }) {
  return (
    <div className="metric">
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-note">{note}</span>
    </div>
  );
}

function Pulse({ label, value }: { label: string; value: number | null }) {
  const percent = value === null ? null : Math.round(value * 100);
  return (
    <div className="progress-row">
      <div className="progress-meta"><span>{label}</span><strong>{percent === null ? "No data yet" : `${percent}%`}</strong></div>
      <div className="track"><span style={{ width: `${percent ?? 0}%` }} /></div>
    </div>
  );
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default async function Dashboard() {
  const user = (await currentUser())!;
  const student = user.role === "STUDENT";
  const [learner, staff, modules] = await Promise.all([
    student ? studentDashboard(user) : null,
    student ? null : staffDashboard(user),
    student ? (eligibility(user.id, user.institutionId) as Promise<ModuleState[]>) : [],
  ]);
  const upcoming: Upcoming[] = (learner ?? staff)!.upcoming;
  const headline = user.role === "ADMIN" ? "Institution overview" : user.role === "INSTRUCTOR" ? "Teaching overview" : "Your learning desk";

  return (
    <>
      <PageHeader title={`${greeting()}, ${user.name.split(" ")[0]}`} subtitle={headline} />
      <section className="grid metrics">
        {learner ? (
          <>
            <Metric label="Sessions attended" value={learner.attendance} note="Across the current program" />
            <Metric
              label="Cohort position"
              value={learner.rank ? `#${learner.rank}` : "—"}
              note={learner.rank ? `Of ${learner.cohortSize} · ${learner.verified} verified solutions` : "Not enrolled in a cohort"}
            />
            <Metric label="Upcoming sessions" value={upcoming.length} note="On your calendar" />
            <Metric label="Pending work" value={learner.pending} note="Problems still to solve or revise" />
          </>
        ) : (
          <>
            <Metric label="Active students" value={staff!.students} note={user.role === "ADMIN" ? "Across the institution" : "In your cohorts"} />
            <Metric label="Active cohorts" value={staff!.cohorts} note={user.role === "ADMIN" ? "Across the institution" : "That you teach"} />
            <Metric label="Upcoming sessions" value={upcoming.length} note="On your calendar" />
            <Metric label="Pending evaluations" value={staff!.pending} note="Waiting for review" />
          </>
        )}
      </section>
      <section className="grid dashboard-grid">
        <div className="panel">
          <div className="panel-head"><h2>Next on the calendar</h2><Link className="link" href="/calendar">View full calendar</Link></div>
          <div className="session-list">
            {upcoming.length ? upcoming.map(s => (
              <article className="session" key={s._id}>
                <div className="date-tile"><strong>{format(new Date(s.startsAt), "dd")}</strong><span>{format(new Date(s.startsAt), "MMM")}</span></div>
                <div><h3>{s.title}</h3><p>{format(new Date(s.startsAt), "h:mm a")} · {s.location || "Online"} · {s.cohortId?.name}</p></div>
                <span className="pill">Scheduled</span>
              </article>
            )) : <div className="empty">No upcoming sessions. Your calendar is clear.</div>}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><h2>{student ? "Module path" : "Program pulse"}</h2></div>
          {student ? (
            <div className="progress-stack">
              {modules.length === 0 && <div className="empty">No modules have been published yet.</div>}
              {modules.slice(0, 5).map(m => (
                <div className="progress-row" key={String(m._id)}>
                  <div className="progress-meta"><span>{m.name}</span><strong>{m.verified}/{m.minimumVerified}</strong></div>
                  <div className="track"><span style={{ width: `${Math.min(100, (m.verified / m.minimumVerified) * 100)}%` }} /></div>
                  <span className="metric-note">{m.unlocked ? (m.complete ? "Complete" : `${m.remaining} verified solutions remaining`) : "Locked until previous module is complete"}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="progress-stack">
              <Pulse label="Attendance at past sessions" value={staff!.pulse.attendance} />
              <Pulse label="Verified solutions vs. curriculum target" value={staff!.pulse.curriculum} />
              <Pulse label="Submissions evaluated" value={staff!.pulse.evaluations} />
            </div>
          )}
        </div>
      </section>
    </>
  );
}
