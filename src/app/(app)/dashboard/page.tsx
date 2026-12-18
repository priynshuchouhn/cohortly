import { redirect } from "next/navigation";
import { ReminderAsk } from "@/components/reminder-ask";
import { mailConfigured } from "@/lib/mail";
import { format } from "date-fns";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { eligibility, staffDashboard, studentDashboard } from "@/lib/services";
import { ArrowRight, CalendarCheck, CircleCheck, ClipboardCheck, ListChecks, MessageSquareWarning, QrCode, Rocket, UserX } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { LocalTime } from "@/components/date-time-input";
import { nextSteps, type Step } from "@/lib/next-steps";
import { Announcements } from "@/components/announcements";
import { announcementsFor } from "@/lib/announce";
import { staffCohortIds } from "@/lib/services";
import { Cohort, User } from "@/lib/models";
import { learningPath } from "@/lib/path";
import { DailyCard } from "@/components/daily-card";
import { PulseCard } from "@/components/pulse-card";
import { pulseDue } from "@/lib/pulse";
import { SessionFeedbackCard } from "@/components/session-feedback";
import { feedbackDue } from "@/lib/session-feedback";
import { Celebrate } from "@/components/celebrate";
import { dailyProblem } from "@/lib/fun";
import { studentProgress } from "@/lib/engage";

const ICONS: Record<Step["icon"], typeof QrCode> = { checkin: QrCode, fix: MessageSquareWarning, review: ClipboardCheck, solve: ListChecks, attendance: CalendarCheck, absence: UserX, setup: Rocket };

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

const KIND = { note: "Note", video: "Video", practice: "Practice question" } as const;

export default async function Dashboard() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const student = user.role === "STUDENT";
  // Everything the page needs is asked for at once; one after another, each wait added to the load time.
  const [steps, daily, progress, learning, announcements, staffCohorts, learner, staff, modules] = await Promise.all([
    nextSteps(user),
    dailyProblem(user),
    student ? studentProgress(user.institutionId, user.id) : null,
    student ? learningPath(user) : null,
    announcementsFor(user),
    student ? [] : staffCohortIds(user).then(allowed => Cohort.find({ institutionId: user.institutionId, ...(allowed ? { _id: { $in: allowed } } : {}) }).select("name").sort({ name: 1 }).lean() as Promise<{ _id: unknown; name: string }[]>),
    student ? studentDashboard(user) : null,
    student ? null : staffDashboard(user),
    student ? (eligibility(user.id, user.institutionId) as Promise<ModuleState[]>) : [],
  ]);
  const level = progress?.summary.level;
  // Asked once, and only when email can actually be sent.
  const askReminders = mailConfigured() && (await User.findById(user.id).select("emailReminders emailNotifications").lean().then((u: { emailReminders?: boolean; emailNotifications?: boolean } | null) => u?.emailReminders === undefined && u?.emailNotifications !== false));
  const upcoming: Upcoming[] = (learner ?? staff)!.upcoming;
  const headline = user.role === "ADMIN" ? "Here is what is happening across your institution." : user.role === "INSTRUCTOR" ? "Here is what your cohorts need from you." : "Here is what to work on and what is coming up.";

  const askClass = student ? await feedbackDue(user) : null;
  return (
    <>
      <PageHeader title={`${greeting()}, ${user.name.split(" ")[0]}`} subtitle={headline} />
      {askReminders && <ReminderAsk email={user.email} />}
      <section className="grid metrics">
        {learner ? (
          <>
            <Metric label="Sessions attended" value={learner.attendance} note="Since you joined" />
            <Metric
              label="Leaderboard rank"
              value={learner.rank ? `#${learner.rank}` : "—"}
              note={learner.rank ? `Out of ${learner.cohortSize} students · ${learner.verified} approved` : "Not enrolled in a cohort"}
            />
            <Metric label="Upcoming sessions" value={upcoming.length} note="On your calendar" />
            <Metric label="Problems left" value={learner.pending} note="To solve or revise" />
          </>
        ) : (
          <>
            <Metric label="Active students" value={staff!.students} note={user.role === "ADMIN" ? "Across the institution" : "In your cohorts"} />
            <Metric label="Active cohorts" value={staff!.cohorts} note={user.role === "ADMIN" ? "Across the institution" : "That you teach"} />
            <Metric label="Upcoming sessions" value={upcoming.length} note="On your calendar" />
            <Metric label="Waiting for review" value={staff!.pending} note="Submissions to evaluate" />
          </>
        )}
      </section>
      <section className="home-grid">
        <div className="home-main">
          {learning && learning.total > 0 && (
            <section className="panel continue-card" aria-labelledby="continue-title">
              <div>
                <h2 id="continue-title">{learning.current ? "Continue learning" : "Course material finished"}</h2>
                {learning.current?.next
                  ? <p><strong>{learning.current.next.title}</strong><span>{KIND[learning.current.next.kind]} · Module {learning.current.order}: {learning.current.name}</span></p>
                  : <p><span>You have ticked off every note, video and practice question. Revise, or try the daily problem.</span></p>}
                <div className="progress-meta"><span>Course progress</span><strong>{learning.percent}% · {learning.done} of {learning.total}</strong></div>
                <div className="track"><span style={{ width: `${learning.percent}%` }} /></div>
              </div>
              <Link className="button" href={learning.current ? `/curriculum/${learning.current.id}` : "/curriculum"}>{learning.current ? (learning.done ? "Continue" : "Start learning") : "Open curriculum"}</Link>
            </section>
          )}
          {daily && student && <DailyCard daily={daily} canSolve />}
              <h2 className="section-title">Do next</h2>
          {steps.length ? (
            <div className="todo">
              {steps.map(step => {
                const Icon = ICONS[step.icon];
                return (
                  <Link className={`todo-item${step.urgent ? " urgent" : ""}`} href={step.href} key={step.key}>
                    <span className="todo-icon"><Icon aria-hidden="true" /></span>
                    <span className="todo-text"><strong>{step.title}</strong><span>{step.detail}</span></span>
                    <span className="todo-go"><span>{step.action}</span><ArrowRight aria-hidden="true" /></span>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="all-clear"><CircleCheck aria-hidden="true" />{student ? "You are all caught up. Nothing needs your attention right now." : "Nothing is waiting on you right now."}</div>
          )}
          {askClass && <SessionFeedbackCard key={askClass.id} sessionId={askClass.id} title={askClass.title} />}
          {student && (await pulseDue(user)) && <PulseCard />}
        </div>
        <aside className="home-side">
          <Announcements items={announcements} viewer={{ id: user.id, role: user.role }} cohorts={staffCohorts} />
          <div className="panel">
            <div className="panel-head"><h2>Upcoming sessions</h2><Link className="link" href="/calendar">See all</Link></div>
            <div className="session-list">
              {upcoming.length ? upcoming.map(s => (
                <article className="session" key={s._id}>
                  <div className="date-tile"><strong>{format(new Date(s.startsAt), "dd")}</strong><span>{format(new Date(s.startsAt), "MMM")}</span></div>
                  <div><h3><Link className="row-link" href={`/sessions/${s._id}`}>{s.title}</Link></h3><p><LocalTime value={new Date(s.startsAt).toISOString()} /> · {s.location || "Online"}{student ? "" : ` · ${s.cohortId?.name ?? ""}`}</p></div>
                  <Link className="button secondary small" href={`/sessions/${s._id}`}>Details</Link>
                </article>
              )) : <div className="empty">{student ? "No sessions are scheduled yet. They will appear here when your instructor adds them." : <>No sessions are scheduled. <Link className="link" href="/calendar">Schedule one</Link></>}</div>}
            </div>
          </div>
          <div className="panel">
            <div className="panel-head"><h2>{student ? "Your curriculum" : "How the program is going"}</h2>{student && <Link className="link" href="/curriculum">See all</Link>}</div>
            {student ? (
              <div className="progress-stack">
                {modules.length === 0 && <div className="empty">No modules have been published yet.</div>}
                {modules.slice(0, 5).map(m => (
                  <div className="progress-row" key={String(m._id)}>
                    <div className="progress-meta"><span>{m.name}</span><strong>{m.verified}/{m.minimumVerified}</strong></div>
                    <div className="track"><span style={{ width: `${Math.min(100, (m.verified / m.minimumVerified) * 100)}%` }} /></div>
                    <span className="metric-note">{m.unlocked ? (m.complete ? "Complete" : `${m.remaining} more approved ${m.remaining === 1 ? "solution" : "solutions"} to finish`) : "Locked until you finish the module before it"}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="progress-stack">
                <Pulse label="Students attending sessions" value={staff!.pulse.attendance} />
                <Pulse label="Curriculum completed" value={staff!.pulse.curriculum} />
                <Pulse label="Submissions reviewed" value={staff!.pulse.evaluations} />
              </div>
            )}
          </div>
          {level && progress && (
            <>
              <Celebrate scope={`progress:${user.id}`} achievements={[...progress.badges.map(b => ({ key: `badge:${b.key}`, message: `New badge: ${b.label}` })), { key: `level:${level.number}`, message: `Level ${level.number}: ${level.name}` }]} />
              <Link href="/progress" aria-label={`Level ${level.number}, ${level.name}. Open my progress`} style={{ display: "block" }}>
              <div className="level-card">
                <div className="level-badge"><span><small>Level</small>{level.number}</span></div>
                <div className="level-body">
                  <strong>{level.name}</strong>
                  <div className="track" role="progressbar" aria-valuenow={Math.round(level.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to the next level"><span style={{ width: `${Math.round(level.progress * 100)}%` }} /></div>
                  <div className="progress-meta"><span>{level.xp} XP</span><span>{level.next ? `${level.next - level.xp} XP to ${level.nextName}` : "Top level reached"}</span></div>
                </div>
              </div>
              </Link>
            </>
          )}
        </aside>
      </section>
    </>
  );
}
