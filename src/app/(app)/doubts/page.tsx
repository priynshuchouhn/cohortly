import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Assignment, Session } from "@/lib/models";
import { listDoubts, type Doubt } from "@/lib/doubts";

export const dynamic = "force-dynamic";

function Item({ d, student }: { d: Doubt; student: boolean }) {
  return (
    <article className="panel doubt">
      <div className="panel-head">
        <h2 style={{ fontSize: 15 }}>{d.body}</h2>
        <span className={`pill ${d.resolved ? "grey" : d.answered ? "" : "amber"}`}>{d.resolved ? "resolved" : d.answered ? "answered" : "waiting"}</span>
      </div>
      <p className="meta"><span>{d.mine ? "You" : d.author}</span><span><LocalTime value={d.createdAt} /></span><span>On <Link className="link" href={d.target.link}>{d.target.title}</Link></span>{!student && d.cohort && <span>{d.cohort}</span>}</p>
      {d.replies.map(r => <p className="reply" key={r.id}><b>{r.author}{r.staff ? " · instructor" : ""}</b> {r.body}</p>)}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "10px 0 0" }}>
        <Modal label={student ? "Help answer" : "Answer"} title="Reply" secondary>
          <ApiForm action="/api/discussions" submitLabel="Post reply" success="Reply posted">
            <input type="hidden" name="targetType" value={d.target.type} />
            <input type="hidden" name="targetId" value={d.target.id} />
            <input type="hidden" name="parentId" value={d.id} />
            <p className="prose" style={{ marginTop: 0 }}>{d.body}</p>
            <label className="field"><span>Your reply<b className="req" aria-hidden="true">*</b></span><textarea name="body" rows={4} minLength={2} maxLength={4000} required /></label>
          </ApiForm>
        </Modal>
        {(!student || d.mine) && <ActionButton action={`/api/discussions/${d.id}`} method="PATCH" body={{ resolved: !d.resolved }} label={d.resolved ? "Reopen" : "Mark resolved"} className="plain-button link" success={d.resolved ? "Reopened" : "Marked resolved"} />}
      </div>
    </article>
  );
}

export default async function DoubtsPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  const student = me.role === "STUDENT";
  const doubts = await listDoubts(me);
  const open = doubts.filter(d => d.open);
  const rest = doubts.filter(d => !d.open);
  let targets: { value: string; label: string }[] = [];
  if (student && me.cohortId) {
    await connectDb();
    const where = { institutionId: me.institutionId, cohortId: me.cohortId };
    const [assignments, sessions] = await Promise.all([
      Assignment.find(where).select("title").sort({ createdAt: -1 }).limit(20).lean() as Promise<{ _id: unknown; title: string }[]>,
      Session.find({ ...where, status: { $ne: "CANCELLED" } }).select("title").sort({ startsAt: -1 }).limit(10).lean() as Promise<{ _id: unknown; title: string }[]>,
    ]);
    targets = [...assignments.map(a => ({ value: `ASSIGNMENT:${a._id}`, label: `Assignment: ${a.title}` })), ...sessions.map(s => ({ value: `SESSION:${s._id}`, label: `Session: ${s.title}` }))];
  }
  return (
    <>
      <PageHeader
        title="Doubts"
        subtitle={student ? "Ask when you are stuck. Classmates and instructors can both answer." : "Questions from students. The ones nobody on staff has answered are listed first."}
        action={student && targets.length > 0 && (
          <Modal label="Ask a doubt" title="Ask a doubt">
            <ApiForm action="/api/doubts" submitLabel="Ask" success="Posted. You will be told when someone replies.">
              <label className="field"><span>About<b className="req" aria-hidden="true">*</b></span><select name="target" required>{targets.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
              <label className="field"><span>Your question<b className="req" aria-hidden="true">*</b></span><textarea name="body" rows={4} minLength={2} maxLength={4000} required placeholder="Say what you tried and where it stops making sense." /></label>
            </ApiForm>
          </Modal>
        )}
      />
      {doubts.length === 0 && <div className="panel empty"><h2>No doubts yet</h2><p>{student ? "Use Ask a doubt when something does not make sense. Nobody is marked down for asking." : "When a student asks a question on an assignment or session, it shows up here."}</p></div>}
      {open.length > 0 && <><h2 className="section-title">Waiting for an answer · {open.length}</h2><div className="card-grid" style={{ marginBottom: 20 }}>{open.map(d => <Item key={d.id} d={d} student={student} />)}</div></>}
      {rest.length > 0 && <><h2 className="section-title">Answered and resolved</h2><div className="card-grid">{rest.map(d => <Item key={d.id} d={d} student={student} />)}</div></>}
    </>
  );
}
