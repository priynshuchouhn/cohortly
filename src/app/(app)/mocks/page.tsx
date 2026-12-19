import { redirect } from "next/navigation";
import { CalendarClock, CalendarPlus, CircleCheck, Handshake, Hourglass, MessageSquareQuote, Users } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { DateTimeInput, LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort } from "@/lib/models";
import { roundsFor, type MockView } from "@/lib/mock";
import { staffCohortIds } from "@/lib/services";

export const dynamic = "force-dynamic";

const SCALE = [["problemSolving", "Problem solving"], ["communication", "Explaining their thinking"], ["code", "Code quality"]] as const;

function Ratings({ f }: { f: MockView["feedback"][number] }) {
  return (
    <div className="rubric-lines mock-ratings">
      {([["Problem solving", f.problemSolving], ["Explaining", f.communication], ["Code", f.code]] as const).map(([label, value]) => (
        <div key={label}><span>{label}</span><span className="track" aria-hidden="true"><span style={{ width: `${(value / 5) * 100}%` }} /></span><b>{value}/5</b></div>
      ))}
    </div>
  );
}

/** A 1–5 average as a coloured chip, so a weak column stands out in the table. */
function Score({ values }: { values: number[] }) {
  if (!values.length) return <span className="muted">—</span>;
  const n = values.reduce((a, b) => a + b, 0) / values.length;
  return <span className={`score-chip ${n >= 4 ? "good" : n >= 3 ? "mid" : "low"}`}>{n.toFixed(1)}</span>;
}

export default async function MocksPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  const student = me.role === "STUDENT";
  const rounds = await roundsFor(me);
  let cohorts: { _id: unknown; name: string }[] = [];
  if (!student) {
    await connectDb();
    const allowed = await staffCohortIds(me);
    cohorts = await Cohort.find({ institutionId: me.institutionId, ...(allowed ? { _id: { $in: allowed } } : {}) }).select("name").sort({ name: 1 }).lean();
  }
  const expected = rounds.reduce((n, r) => n + (student ? r.groups.reduce((k, g) => k + (g.members.some(m => m.id === me.id) ? g.members.length - 1 : 0), 0) : r.expected), 0);
  const given = rounds.reduce((n, r) => n + r.feedback.filter(f => !student || f.from === me.id).length, 0);
  const received = rounds.flatMap(r => r.feedback.filter(f => !student || f.to === me.id));
  const overall = received.length ? (received.reduce((n, f) => n + f.problemSolving + f.communication + f.code, 0) / (received.length * 3)).toFixed(1) : "—";
  return (
    <>
      <PageHeader
        title="Mock interviews"
        subtitle={student ? "You are paired with a classmate. Take turns interviewing each other, then leave honest feedback." : "Start a round and students are paired at random. Each one interviews their partner and leaves feedback."}
        action={!student && cohorts.length > 0 && (
          <Modal label="Start a round" title="Start a mock interview round">
            <ApiForm action="/api/mocks" submitLabel="Pair students and notify them" success="Round started. Students have been paired.">
              <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={3} maxLength={120} required placeholder="Arrays and hashing mock" /></label>
              <div className="form-row">
                <label className="field"><span>Cohort<b className="req" aria-hidden="true">*</b></span><select name="cohortId" required>{cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}</select></label>
                <label className="field">Finish by <DateTimeInput name="dueAt" /></label>
              </div>
              <label className="field">Instructions <textarea name="notes" rows={3} maxLength={2000} placeholder="30 minutes each way. Pick one medium problem from this week's module." /></label>
            </ApiForm>
          </Modal>
        )}
      />
      {rounds.length === 0 && <div className="panel empty"><h2>No rounds yet</h2><p>{student ? "When your instructor starts a round, your partner will show up here." : "Use Start a round to pair up a cohort. With an odd number, one group has three people."}</p></div>}
      {rounds.length > 0 && (
        <ul className="stat-strip" aria-label="Summary">
          <li><span><Handshake aria-hidden="true" /></span><strong>{rounds.length}</strong>{rounds.length === 1 ? "round" : "rounds"}</li>
          <li><span><CircleCheck aria-hidden="true" /></span><strong>{given}</strong>{student ? "feedback forms you sent" : "feedback forms in"}</li>
          <li><span><Hourglass aria-hidden="true" /></span><strong>{Math.max(0, expected - given)}</strong>{student ? "still to send" : "still to come"}</li>
          <li><span><MessageSquareQuote aria-hidden="true" /></span><strong>{overall}</strong>{student ? "your average rating out of 5" : "average rating out of 5"}</li>
        </ul>
      )}
      <div className={student ? "card-grid" : "stack"}>
        {rounds.map(r => {
          const given = r.feedback.length;
          return (
            <article className={`panel module-card assign-card mock-card ${!student && given >= r.expected && r.expected > 0 ? "complete" : "active"}`} key={r.id}>
              <div className="panel-head">
                <h2>{r.title}</h2>
                {student ? null : <span className={`pill ${given >= r.expected ? "" : "amber"}`}>{given} of {r.expected} feedback forms in</span>}
              </div>
              <p className="meta assign-meta">{!student && <span><Users aria-hidden="true" />{r.cohort}</span>}<span><CalendarPlus aria-hidden="true" />Started <LocalTime value={r.createdAt} time={false} /></span>{r.dueAt && <span><CalendarClock aria-hidden="true" />Finish by <LocalTime value={r.dueAt} /></span>}</p>
              {!student && r.expected > 0 && <div className="progress-row assign-progress"><div className="progress-meta"><span>Feedback</span><strong>{given} of {r.expected}</strong></div><div className="track"><span style={{ width: `${Math.min(100, (given / r.expected) * 100)}%` }} /></div></div>}
              {r.notes && <p className="prose">{r.notes}</p>}
              {student ? r.groups.map(g => g.members.filter(m => m.id !== me.id).map(partner => {
                const mine = r.feedback.find(f => f.from === me.id && f.to === partner.id);
                const theirs = r.feedback.find(f => f.from === partner.id && f.to === me.id);
                return (
                  <div className="mock-partner" key={partner.id}>
                    <span className="avatar" aria-hidden="true">{partner.name.trim().charAt(0).toUpperCase()}</span>
                    <div className="mock-who"><span className="metric-note">Your partner</span><strong>{partner.name}</strong><div className="metric-note">{mine ? "You have left feedback. You can update it." : "Leave feedback once you have interviewed them."}</div></div>
                    <Modal label={mine ? "Edit your feedback" : "Leave feedback"} title={`Feedback for ${partner.name}`} secondary={Boolean(mine)}>
                      <ApiForm action={`/api/mocks/${r.id}/feedback`} submitLabel="Send feedback" success="Feedback sent">
                        <input type="hidden" name="to" value={partner.id} />
                        {SCALE.map(([key, label]) => (
                          <label className="field" key={key}><span>{label}<b className="req" aria-hidden="true">*</b></span>
                            <select name={key} required defaultValue={mine ? String(mine[key]) : ""}>
                              <option value="" disabled>Choose 1 to 5</option>
                              <option value="1">1 · struggled</option><option value="2">2</option><option value="3">3 · fine</option><option value="4">4</option><option value="5">5 · excellent</option>
                            </select>
                          </label>
                        ))}
                        <label className="field"><span>One thing they did well and one to work on<b className="req" aria-hidden="true">*</b></span><textarea name="comment" rows={4} minLength={3} maxLength={2000} required defaultValue={mine?.comment} /></label>
                      </ApiForm>
                    </Modal>
                    {theirs && <div className="mock-received"><b><MessageSquareQuote aria-hidden="true" />What {partner.name} said about you</b><Ratings f={theirs} /><p className="prose" style={{ margin: "4px 0 0" }}>{theirs.comment}</p></div>}
                  </div>
                );
              })) : (
                <>
                  <div className="table-wrap sub-table">
                    <table>
                      <thead><tr><th>Student</th><th>Partner</th><th>Problem solving</th><th>Explaining</th><th>Code</th><th>Gave feedback</th></tr></thead>
                      <tbody>
                        {r.groups.flatMap(g => g.members.map(m => {
                          const got = r.feedback.filter(f => f.to === m.id);
                          const gave = r.feedback.filter(f => f.from === m.id).length;
                          return (
                            <tr key={m.id}>
                              <td><span className="who"><span className="avatar" aria-hidden="true">{m.name.trim().charAt(0).toUpperCase()}</span>{m.name}</span></td>
                              <td>{g.members.filter(x => x.id !== m.id).map(x => x.name).join(", ")}</td>
                              <td><Score values={got.map(f => f.problemSolving)} /></td><td><Score values={got.map(f => f.communication)} /></td><td><Score values={got.map(f => f.code)} /></td>
                              <td><span className={`pill ${gave >= g.members.length - 1 ? "" : gave ? "amber" : "grey"}`}>{gave >= g.members.length - 1 ? "Yes" : gave ? "Partly" : "Not yet"}</span></td>
                            </tr>
                          );
                        }))}
                      </tbody>
                    </table>
                  </div>
                  <p style={{ margin: "10px 0 0" }}><ActionButton action={`/api/mocks/${r.id}`} method="DELETE" label="Delete round" className="plain-button link" confirm={`Delete "${r.title}" and its feedback? This cannot be undone.`} success="Round deleted" /></p>
                </>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
