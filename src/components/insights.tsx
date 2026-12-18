import Link from "next/link";
import type { Criterion, MasteryLevel, RiskLevel, StudentInsight } from "@/lib/insights";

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
      <div className="panel-head"><h2>Who needs attention</h2><span className="metric-note">{students.length} of {total} students</span></div>
      {students.length ? (
        <ul className="attention">
          {students.map(s => (
            <li key={s.id}>
              <div><strong><Link className="row-link" href={`/students/${s.id}`}>{s.name}</Link></strong><RiskPill level={s.risk.level} /></div>
              <ul>{s.risk.reasons.map(reason => <li key={reason}>{reason[0].toUpperCase() + reason.slice(1)}</li>)}</ul>
            </li>
          ))}
        </ul>
      ) : <div className="all-clear" style={{ margin: 0 }}>Everyone in this cohort is on track.</div>}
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
      <div className="panel-head"><h2>Topic mastery</h2><span className="metric-note">Approved problems out of those assigned</span></div>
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
      <div className="panel-head"><h2>Rubric breakdown</h2><span className="metric-note">Average share of marks earned per criterion</span></div>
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
    <section className="grid dashboard-grid" style={{ marginBottom: 16 }}>
      <div className="panel">
        <div className="panel-head"><h2>How they are doing</h2><RiskPill level={student.risk.level} /></div>
        {student.risk.reasons.length
          ? <ul className="prose" style={{ margin: 0, paddingLeft: 18 }}>{student.risk.reasons.map(r => <li key={r}>{r[0].toUpperCase() + r.slice(1)}</li>)}</ul>
          : <p className="prose" style={{ margin: 0 }}>Nothing in attendance, deadlines, activity or marks suggests a problem.</p>}
        <dl className="facts">
          <div><dt>Sessions attended</dt><dd>{f.sessions.length ? `${attended} of ${f.sessions.length}` : "None held yet"}</dd></div>
          <div><dt>Due problems submitted</dt><dd>{f.dueProblems ? `${f.dueProblems - f.missedProblems} of ${f.dueProblems}` : "None due yet"}</dd></div>
          <div><dt>Last active</dt><dd>{f.daysInactive === null ? "Never" : f.daysInactive === 0 ? "Today" : `${f.daysInactive} ${f.daysInactive === 1 ? "day" : "days"} ago`}</dd></div>
          <div><dt>Waiting on changes</dt><dd>{f.openChanges}</dd></div>
        </dl>
        <p className="metric-note" style={{ margin: "12px 0 0" }}>Only staff can see this panel.</p>
      </div>
      <div className="panel">
        <div className="panel-head"><h2>Rubric strengths</h2><span className="metric-note">vs cohort average</span></div>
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
