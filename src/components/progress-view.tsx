import Link from "next/link";
import type { ReactNode } from "react";
import { Award, BookOpen, CalendarCheck, CircleCheck, FileCode2, Flame, Lock, Medal, TrendingUp, Trophy } from "lucide-react";
import { MarksChart } from "@/components/analytics-charts";
import { LocalTime } from "@/components/date-time-input";
import { Celebrate } from "@/components/celebrate";
import { StatusPill } from "@/components/status-pill";
import type { studentProgress } from "@/lib/engage";

type Progress = NonNullable<Awaited<ReturnType<typeof studentProgress>>>;
const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);

/** One student's attendance, work and feedback. Shown to the student and to their instructors. */
export function ProgressView({ data, celebrate = false, after }: { data: Progress; celebrate?: boolean; after?: ReactNode }) {
  const { summary, badges, modules, attendance, submissions, marks } = data;
  const chart = marks.map(m => ({ label: m.at.slice(5, 10), title: m.title, marks: m.marks }));
  const level = summary.level;
  const state = summary.streakState;
  // Shown to the student only: staff looking at this page should not trigger a celebration.
  const achievements = [...badges.map(b => ({ key: `badge:${b.key}`, message: `New badge: ${b.label}` })), { key: `level:${level.number}`, message: `Level ${level.number}: ${level.name}` }];
  return (
    <>
      {celebrate && <Celebrate scope={`progress:${data.student.id}`} achievements={achievements} />}
      <div className="level-card hero">
        <div className="level-badge"><span><small>Level</small>{level.number}</span></div>
        <Medal className="level-art" aria-hidden="true" />
        <div className="level-body">
          <strong>{level.name}</strong>
          <div className="track" role="progressbar" aria-valuenow={Math.round(level.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to the next level"><span style={{ width: `${Math.round(level.progress * 100)}%` }} /></div>
          <div className="progress-meta"><span>{level.xp} XP</span><span>{level.next ? `${level.next - level.xp} XP to ${level.nextName}` : "Top level reached"}</span></div>
        </div>
      </div>
      <section className="grid metrics rich">
        <div className="metric tone-teal"><span className="metric-icon"><CalendarCheck aria-hidden="true" /></span><span className="metric-label">Attendance</span><strong className="metric-value">{percent(summary.attendanceRate)}</strong><span className="metric-note">{summary.attended} of {summary.sessionsHeld} sessions</span></div>
        <div className="metric tone-blue"><span className="metric-icon"><CircleCheck aria-hidden="true" /></span><span className="metric-label">Approved solutions</span><strong className="metric-value">{summary.verified}</strong><span className="metric-note">{summary.points} points</span></div>
        <div className="metric tone-violet"><span className="metric-icon"><Trophy aria-hidden="true" /></span><span className="metric-label">Cohort rank</span><strong className="metric-value">{summary.rank ? `#${summary.rank}` : "—"}</strong><span className="metric-note">{summary.cohortSize ? `of ${summary.cohortSize} students` : "Not in a cohort"}</span></div>
        <div className="metric tone-amber"><span className="metric-icon"><Flame aria-hidden="true" /></span><span className="metric-label">Weekly streak</span><strong className="metric-value">{summary.streak}</strong><span className="metric-note">{summary.streak === 1 ? "week" : "weeks"} in a row{state.activeThisWeek ? "" : summary.streak ? " · do something this week to keep it" : ""}{state.freezes ? ` · ${state.freezes} missed ${state.freezes === 1 ? "week" : "weeks"} forgiven` : ""}</span></div>
      </section>
      {after}

      <div className="detail-grid progress-detail">
        <div className="stack">
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><TrendingUp aria-hidden="true" /></span>Marks over time</h2></div>
            {chart.length > 1 ? <MarksChart data={chart} /> : <p className="prose" style={{ margin: 0 }}>{chart.length === 1 ? `One evaluation so far: ${chart[0].marks}/100 for ${chart[0].title}.` : "No evaluated work yet."}</p>}
          </section>
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><FileCode2 aria-hidden="true" /></span>Submissions and feedback</h2><span className="metric-note">{submissions.length} in total</span></div>
            <div className="problem-list">
              {submissions.length === 0 && <div className="empty" style={{ padding: 24 }}>Nothing submitted yet.</div>}
              {submissions.map(s => (
                <div className={`problem work-row work-${s.status.toLowerCase()}`} key={s.id} style={{ alignItems: "flex-start" }}>
                  <div>
                    <Link className="row-link" href={`/submissions/${s.id}`}>{s.problem}</Link>
                    <span className="metric-note">{s.assignment} · {s.versions} {s.versions === 1 ? "version" : "versions"} · <LocalTime value={s.updatedAt} time={false} /></span>
                    {s.feedback && <p className="prose work-feedback">{s.feedback}</p>}
                  </div>
                  <span className="actions" style={{ flex: "none" }}>
                    {s.late && <span className="pill grey">late</span>}
                    <StatusPill status={s.status} />
                    {typeof s.marks === "number" && <strong className="mark-num">{s.marks}</strong>}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
        <aside className="stack">
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><Award aria-hidden="true" /></span>Badges</h2></div>
            {badges.length ? (
              <div className="badges">{badges.map(b => <span className="badge-chip" key={b.key} title={b.detail}>{b.key === "streak" ? <Flame /> : <Award />}{b.label}</span>)}</div>
            ) : <p className="prose" style={{ margin: 0 }}>Badges appear for approved solutions, finished modules, weekly streaks and full attendance.</p>}
            <p className="metric-note" style={{ margin: "12px 0 0" }}>XP comes from approved solutions, attending sessions, daily problems, reviewing classmates and keeping your streak. One missed week in four is forgiven.</p>
          </section>
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><BookOpen aria-hidden="true" /></span>Curriculum</h2></div>
            <div className="progress-stack">
              {modules.map(m => (
                <div className={`progress-row${m.complete || m.unlocked ? "" : " locked"}`} key={String(m._id)}>
                  <div className="progress-meta"><span>{m.name}</span><span className={m.complete ? "done" : undefined}>{m.complete ? <><CircleCheck aria-hidden="true" />complete</> : m.unlocked ? `${m.verified}/${m.minimumVerified}` : <><Lock aria-hidden="true" />locked</>}</span></div>
                  <div className="track"><span style={{ width: `${Math.min(100, (m.verified / m.minimumVerified) * 100)}%` }} /></div>
                </div>
              ))}
              {modules.length === 0 && <p className="prose" style={{ margin: 0 }}>No modules yet.</p>}
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><CalendarCheck aria-hidden="true" /></span>Attendance history</h2></div>
            {attendance.length ? (
              <>
                <div className="dots" aria-hidden="true">{[...attendance].reverse().map(a => <span key={a.id} className={`dot ${a.status}`} title={`${a.title}: ${a.status.toLowerCase()}`} />)}</div>
                <p className="dot-legend" aria-hidden="true"><span><i className="dot PRESENT" />present</span><span><i className="dot LATE" />late</span><span><i className="dot ABSENT" />absent</span><span><i className="dot EXCUSED" />excused</span></p>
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
