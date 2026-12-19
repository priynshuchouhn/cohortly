import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarCheck, CircleCheck, ClipboardCheck, Clock, Gauge, Grid3x3, HeartPulse, History, Lightbulb, ListChecks, MessageSquareWarning, Repeat, Smile, Sparkle, Timer, Target, TriangleAlert, UsersRound } from "lucide-react";
import type { Behaviour, Criterion, MasteryLevel, RiskLevel, StudentInsight } from "@/lib/insights";
import { TIMING_LABEL, type TimingBucket, type Trend } from "@/lib/behaviour";
import type { PulseWeek } from "@/lib/pulse";
import type { TimelineEvent } from "@/lib/activity";
import { LocalTime } from "@/components/date-time-input";

const percent = (share: number | undefined | null) => (share === undefined || share === null ? "—" : `${Math.round(share * 100)}%`);
const RISK: Record<RiskLevel, { label: string; tone: string }> = { high: { label: "Needs attention", tone: "red" }, watch: { label: "Keep an eye on", tone: "amber" }, ok: { label: "On track", tone: "" } };
const LEVEL: Record<MasteryLevel, string> = { empty: "Nothing assigned", none: "Not started", attempted: "Submitted, none approved yet", progress: "Some approved", complete: "Module complete" };

export function RiskPill({ level }: { level: RiskLevel }) {
  return <span className={`pill ${RISK[level].tone}`}>{RISK[level].label}</span>;
}

/** Students who need a conversation, most pressing first, each with the reasons spelled out. */
export function AttentionList({ students, total }: { students: StudentInsight[]; total: number }) {
  return (
    <section className="panel" id="attention">
      <div className="panel-head"><h2><span className="head-icon"><TriangleAlert aria-hidden="true" /></span>Who needs attention</h2><span className="metric-note">{students.length} of {total} students</span></div>
      {students.length ? (
        <ul className="attention">
          {students.map(s => (
            <li key={s.id} className={`risk-${s.risk.level}`}>
              <div><strong className="who"><span className="avatar" aria-hidden="true">{s.name.trim().charAt(0).toUpperCase()}</span><Link className="row-link" href={`/students/${s.id}`}>{s.name}</Link></strong><RiskPill level={s.risk.level} /></div>
              <ul>{s.risk.reasons.map(reason => <li key={reason}>{reason[0].toUpperCase() + reason.slice(1)}</li>)}</ul>
            </li>
          ))}
        </ul>
      ) : <div className="all-clear" style={{ margin: 0 }}><CircleCheck aria-hidden="true" />Everyone in this cohort is on track.</div>}
      <p className="metric-note" style={{ margin: "14px 0 0" }}>Based on recent attendance, missed deadlines, days without activity, work sent back and falling marks. Visible to staff only. Use it as a reason to talk to the student.</p>
    </section>
  );
}

type ModuleRow = { id: string; name: string; order: number; assigned: number; complete: number; averageMarks: number | null };

/** Students against modules: how many of each module's assigned problems are approved. */
export function MasteryGrid({ students, modules }: { students: StudentInsight[]; modules: ModuleRow[] }) {
  const shown = modules.map((m, index) => ({ ...m, index })).filter(m => m.assigned > 0);
  return (
    <section className="panel" id="mastery">
      <div className="panel-head"><h2><span className="head-icon"><Grid3x3 aria-hidden="true" /></span>Topic mastery</h2><span className="metric-note">Approved problems out of those assigned</span></div>
      {shown.length && students.length ? (
        <>
          <div className="heat-wrap">
            <table className="heat">
              <thead><tr><th scope="col">Student</th>{shown.map(m => <th scope="col" key={m.id}>{m.name}</th>)}</tr></thead>
              <tbody>
                {students.map(s => (
                  <tr key={s.id}>
                    <th scope="row"><Link className="row-link" href={`/students/${s.id}`}>{s.name}</Link></th>
                    {shown.map(m => {
                      const cell = s.mastery[m.index];
                      const detail = `${s.name}, ${m.name}: ${LEVEL[cell.level]}. ${cell.approved} of ${cell.assigned} approved, ${cell.attempted} submitted${cell.needsChanges ? `, ${cell.needsChanges} sent back` : ""}${cell.averageMarks === null ? "" : `, average ${Math.round(cell.averageMarks)}/100`}.`;
                      return (
                        <td key={m.id}>
                          <span className={`heat-cell ${cell.level}`} title={detail} aria-label={detail}>
                            {cell.approved}/{cell.assigned}{cell.needsChanges > 0 && cell.level !== "complete" ? <b aria-hidden="true"> !</b> : null}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="heat-total">
                  <th scope="row">Cohort</th>
                  {shown.map(m => <td key={m.id}><span className="metric-note">{m.complete} of {students.length} complete{m.averageMarks === null ? "" : ` · avg ${Math.round(m.averageMarks)}`}</span></td>)}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="heat-legend" aria-hidden="true">
            {(["none", "attempted", "progress", "complete"] as const).map(level => <span key={level}><i className={`heat-cell ${level}`} />{LEVEL[level]}</span>)}
            <span><b>!</b> Work sent back</span>
          </p>
        </>
      ) : <div className="empty">{students.length ? "No problems have been assigned to a module yet." : "No active students in this cohort."}</div>}
    </section>
  );
}

function Bar({ share, mark }: { share: number; mark?: number }) {
  return (
    <span className="mini-bar" aria-hidden="true">
      <span style={{ width: `${Math.round(share * 100)}%` }} />
      {mark !== undefined && <i style={{ left: `${Math.round(mark * 100)}%` }} />}
    </span>
  );
}

/** Each student's average on every rubric criterion, so a teacher can see the kind of weakness, not only the mark. */
export function RubricTable({ students, criteria, cohort }: { students: StudentInsight[]; criteria: Criterion[]; cohort: Record<string, { share: number }> }) {
  const scored = students.filter(s => Object.keys(s.rubric).length);
  return (
    <section className="panel" id="rubric">
      <div className="panel-head"><h2><span className="head-icon"><ListChecks aria-hidden="true" /></span>Rubric breakdown</h2><span className="metric-note">Average share of marks earned per criterion</span></div>
      {scored.length && criteria.length ? (
        <div className="heat-wrap">
          <table className="heat rubric">
            <thead><tr><th scope="col">Student</th>{criteria.map(c => <th scope="col" key={c.key}>{c.label}</th>)}<th scope="col">Scored work</th></tr></thead>
            <tbody>
              {scored.map(s => (
                <tr key={s.id}>
                  <th scope="row"><Link className="row-link" href={`/students/${s.id}`}>{s.name}</Link></th>
                  {criteria.map(c => {
                    const value = s.rubric[c.key];
                    return (
                      <td key={c.key}>
                        {value ? <><strong>{percent(value.share)}</strong>{s.weakest === c.key && <span className="pill amber">Weakest</span>}<Bar share={value.share} mark={cohort[c.key]?.share} /></> : <span className="metric-note">—</span>}
                      </td>
                    );
                  })}
                  <td><span className="metric-note">{s.evaluated} {s.evaluated === 1 ? "solution" : "solutions"}</span></td>
                </tr>
              ))}
              <tr className="heat-total">
                <th scope="row">Cohort average</th>
                {criteria.map(c => <td key={c.key}><strong>{percent(cohort[c.key]?.share)}</strong></td>)}
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      ) : <div className="empty">Rubric scores appear here once solutions have been evaluated with the rubric.</div>}
      {scored.length > 0 && <p className="metric-note" style={{ margin: "12px 0 0" }}>The tick on each bar marks the cohort average. Students without rubric-scored work are not listed.</p>}
    </section>
  );
}

/** The staff-only summary at the top of one student's page. */
export function StudentInsightPanel({ student, criteria, cohort }: { student: StudentInsight; criteria: Criterion[]; cohort: Record<string, { share: number }> }) {
  const f = student.facts;
  const attended = f.sessions.filter(Boolean).length;
  return (
    <section className="grid dashboard-grid insight-pair" style={{ marginBottom: 16 }}>
      <div className={`panel risk-panel risk-${student.risk.level}`}>
        <div className="panel-head"><h2><span className="head-icon"><HeartPulse aria-hidden="true" /></span>How they are doing</h2><RiskPill level={student.risk.level} /></div>
        {student.risk.reasons.length
          ? <ul className="prose reasons" style={{ margin: 0 }}>{student.risk.reasons.map(r => <li key={r}>{r[0].toUpperCase() + r.slice(1)}</li>)}</ul>
          : <p className="prose" style={{ margin: 0 }}>Nothing in attendance, deadlines, activity or marks suggests a problem.</p>}
        <dl className="facts">
          <div><span aria-hidden="true"><CalendarCheck /></span><dt>Sessions attended</dt><dd>{f.sessions.length ? `${attended} of ${f.sessions.length}` : "None held yet"}</dd></div>
          <div><span aria-hidden="true"><ClipboardCheck /></span><dt>Due problems submitted</dt><dd>{f.dueProblems ? `${f.dueProblems - f.missedProblems} of ${f.dueProblems}` : "None due yet"}</dd></div>
          <div><span aria-hidden="true"><Clock /></span><dt>Last active</dt><dd>{f.daysInactive === null ? "Never" : f.daysInactive === 0 ? "Today" : `${f.daysInactive} ${f.daysInactive === 1 ? "day" : "days"} ago`}</dd></div>
          <div><span aria-hidden="true"><MessageSquareWarning /></span><dt>Waiting on changes</dt><dd>{f.openChanges}</dd></div>
        </dl>
        <p className="metric-note" style={{ margin: "12px 0 0" }}>Only staff can see this panel.</p>
      </div>
      <div className="panel">
        <div className="panel-head"><h2><span className="head-icon"><Gauge aria-hidden="true" /></span>Rubric strengths</h2><span className="metric-note">vs cohort average</span></div>
        {Object.keys(student.rubric).length ? (
          <div className="rubric-bars">
            {criteria.filter(c => student.rubric[c.key]).map(c => (
              <div key={c.key}>
                <div className="progress-meta"><span>{c.label}{student.weakest === c.key && <span className="pill amber" style={{ marginLeft: 8 }}>Weakest</span>}</span><strong>{percent(student.rubric[c.key].share)}<span className="metric-note"> · cohort {percent(cohort[c.key]?.share)}</span></strong></div>
                <Bar share={student.rubric[c.key].share} mark={cohort[c.key]?.share} />
              </div>
            ))}
          </div>
        ) : <div className="empty">No rubric-scored work yet.</div>}
      </div>
    </section>
  );
}


/* -------------------------------------------------------------- behaviour */

const DIRECTION: Record<Trend["direction"], { label: string; icon: typeof ArrowRight; tone: string }> = {
  up: { label: "Rising", icon: ArrowUpRight, tone: "up" }, down: { label: "Falling", icon: ArrowDownRight, tone: "down" },
  steady: { label: "Steady", icon: ArrowRight, tone: "" }, new: { label: "New", icon: Sparkle, tone: "" },
};

/** Six weekly bars, oldest on the left, with the direction spelled out beside them. */
export function TrendSpark({ trend }: { trend: Trend }) {
  const d = DIRECTION[trend.direction];
  const Icon = d.icon;
  const n = trend.weeks.length;
  return (
    <span className={`trend ${d.tone}`}>
      <svg viewBox={`0 0 ${n * 8} 24`} width={n * 8} height={24} role="img" aria-label={`Weekly activity, oldest first: ${trend.weeks.join(", ")} out of 100`}>
        {trend.weeks.map((w, i) => {
          const h = Math.max(2, Math.round((w / 100) * 22));
          return <rect key={i} x={i * 8 + 1} y={24 - h} width={6} height={h} rx={2}><title>{`${i === n - 1 ? "This week" : `${n - 1 - i} ${n - 1 - i === 1 ? "week" : "weeks"} ago`}: ${w}/100`}</title></rect>;
        })}
      </svg>
      <span><Icon aria-hidden="true" />{d.label}</span>
    </span>
  );
}

const timingText = (b: Behaviour) => {
  const total = b.timing.early + b.timing.lastDay + b.timing.lastHour + b.timing.late;
  if (!total) return "No deadlines yet";
  if (b.timing.usual) return `Usually ${TIMING_LABEL[b.timing.usual].toLowerCase()}`;
  return "Mixed";
};
const timingDetail = (b: Behaviour) => (Object.keys(TIMING_LABEL) as TimingBucket[]).filter(k => b.timing[k]).map(k => `${TIMING_LABEL[k]} ${b.timing[k]}`).join(" · ");
const feeling = (b: Behaviour) => (b.pulse ? `${b.pulse.confidence}/5${b.pulse.weeksAgo > 1 ? ` (${b.pulse.weeksAgo} wk ago)` : ""}` : "—");

/** How each student works: activity trend, when they hand in, help taken, and how they say they feel. */
export function BehaviourTable({ students }: { students: StudentInsight[] }) {
  if (!students.length) return null;
  return (
    <section className="panel" id="behaviour">
      <div className="panel-head"><h2><span className="head-icon"><UsersRound aria-hidden="true" /></span>How students work</h2><span className="metric-note">Last six weeks</span></div>
      <div className="table-wrap sub-table">
        <table>
          <thead><tr><th>Student</th><th>Activity</th><th>Hands in</th><th>Attempts per problem</th><th>Hints used</th><th>Sure but wrong</th><th>Confidence</th></tr></thead>
          <tbody>
            {students.map(s => (
              <tr key={s.id}>
                <td><span className="who"><span className="avatar" aria-hidden="true">{s.name.trim().charAt(0).toUpperCase()}</span><Link className="row-link" href={`/students/${s.id}`}>{s.name}</Link></span></td>
                <td><TrendSpark trend={s.behaviour.trend} /></td>
                <td>{timingText(s.behaviour)}<div className="metric-note">{timingDetail(s.behaviour)}</div></td>
                <td>{s.behaviour.attemptsPerProblem ?? "—"}</td>
                <td>{s.behaviour.hints}</td>
                <td>{s.behaviour.sureButWrong}</td>
                <td>{feeling(s.behaviour)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="metric-note" style={{ margin: "12px 0 0" }}>Activity counts sessions attended, submissions, quizzes and daily problems each week. &quot;Sure but wrong&quot; counts work sent back, or quiz questions missed, after the student said they were sure. Confidence is their latest weekly check-in.</p>
    </section>
  );
}

/** The cohort's weekly check-in answers, averaged, with anything students wrote. */
export function PulsePanel({ weeks, notes }: { weeks: PulseWeek[]; notes: { name: string; note: string }[] }) {
  const any = weeks.some(w => w.count);
  return (
    <section className="panel" id="pulse">
      <div className="panel-head"><h2><span className="head-icon"><Smile aria-hidden="true" /></span>Weekly check-in</h2><span className="metric-note">1 to 5, cohort average</span></div>
      {any ? (
        <div className="table-wrap sub-table">
          <table>
            <thead><tr><th>Week</th><th>Answers</th><th>How hard it felt</th><th>How confident they feel</th></tr></thead>
            <tbody>{weeks.filter(w => w.count).map(w => <tr key={w.week}><td>{w.label}</td><td>{w.count}</td><td>{w.difficulty ?? "—"}</td><td>{w.confidence ?? "—"}</td></tr>)}</tbody>
          </table>
        </div>
      ) : <div className="empty">No answers yet. Students are asked two questions on their home page once a week.</div>}
      {notes.length > 0 && <ul className="pulse-notes">{notes.map((n, i) => <li key={i}><b>{n.name}</b>{n.note}</li>)}</ul>}
    </section>
  );
}

/** One student's habits, shown beside their progress. */
export function HabitsPanel({ student }: { student: StudentInsight }) {
  const b = student.behaviour;
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-head"><h2><span className="head-icon"><Timer aria-hidden="true" /></span>How they work</h2><TrendSpark trend={b.trend} /></div>
      <dl className="facts">
        <div><span aria-hidden="true"><Timer /></span><dt>Hands in</dt><dd>{timingText(b)}<span className="metric-note" style={{ display: "block" }}>{timingDetail(b)}</span></dd></div>
        <div><span aria-hidden="true"><Repeat /></span><dt>Attempts per problem</dt><dd>{b.attemptsPerProblem ?? "—"}</dd></div>
        <div><span aria-hidden="true"><Lightbulb /></span><dt>Hints used</dt><dd>{b.hints}</dd></div>
        <div><span aria-hidden="true"><Target /></span><dt>Sure but wrong</dt><dd>{b.sureButWrong}</dd></div>
        <div><span aria-hidden="true"><Smile /></span><dt>Latest check-in</dt><dd>{b.pulse ? `Difficulty ${b.pulse.difficulty}/5 · confidence ${b.pulse.confidence}/5` : "Not answered"}{b.pulse?.note && <span className="metric-note" style={{ display: "block" }}>&ldquo;{b.pulse.note}&rdquo;</span>}</dd></div>
      </dl>
    </section>
  );
}

/** Everything a student did, newest first. */
export function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-head"><h2><span className="head-icon"><History aria-hidden="true" /></span>Activity</h2><span className="metric-note">Latest {events.length}</span></div>
      {events.length ? (
        <ol className="timeline">
          {events.map((e, i) => (
            <li key={i} className={`t-${e.kind}`}>
              <span>{e.link ? <Link className="row-link" href={e.link}>{e.text}</Link> : e.text}</span>
              <span className="metric-note"><LocalTime value={e.at} /></span>
            </li>
          ))}
        </ol>
      ) : <div className="empty">Nothing recorded yet.</div>}
      <p className="metric-note" style={{ margin: "12px 0 0" }}>Sign-ins, what they opened, submissions, feedback, quizzes, attendance and practice. Only staff can see this.</p>
    </section>
  );
}
