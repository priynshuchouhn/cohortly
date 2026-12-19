import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import { BookOpen, CalendarClock, ChevronLeft, ClipboardList, FileText, FolderOpen, Info, Link2, MapPin, MessagesSquare, Presentation, UserCheck, UserX, Users, Smile } from "lucide-react";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { FileField } from "@/components/file-field";
import { DateTimeInput, LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Absence, Attendance, Module, Session } from "@/lib/models";
import { Discussion } from "@/components/discussion";
import { listThreads } from "@/lib/engage";
import { getSettings } from "@/lib/settings";
import { attendanceState, sessionScope } from "@/lib/services";
import { objectId } from "@/lib/validation";
import { SessionFeedbackCard } from "@/components/session-feedback";
import { ANSWERS, didNotLand, myFeedback, sessionFeedback } from "@/lib/session-feedback";

export const dynamic = "force-dynamic";

type Resource = { _id: unknown; title: string; url: string; kind?: string; published?: boolean };

export default async function SessionDetail({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const { id } = await params;
  if (!objectId.safeParse(id).success) notFound();
  await connectDb();
  const session = await Session.findOne({ ...sessionScope(me), _id: id }).populate("cohortId", "name").populate("instructorId", "name").populate("moduleId", "name").lean();
  if (!session) notFound();

  const student = me.role === "STUDENT";
  const manage = me.role === "ADMIN" || String(session.instructorId?._id) === me.id;
  const [threads, request, settings] = await Promise.all([
    listThreads(me, "SESSION", id),
    student ? Absence.findOne({ sessionId: id, studentId: me.id }).lean() : null,
    getSettings(me.institutionId),
  ]);
  const [modules, mine] = await Promise.all([
    manage ? Module.find({ institutionId: me.institutionId }).select("name").sort({ order: 1 }).lean() : [],
    student ? Attendance.findOne({ sessionId: id, studentId: me.id }).lean() : null,
  ]);
  const finished = session.status !== "CANCELLED" && (session.status === "COMPLETED" || new Date(session.endsAt) <= new Date());
  const [myAnswer, landed] = await Promise.all([
    student && finished ? myFeedback(me, session, mine?.status) : null,
    !student && finished ? sessionFeedback(id) : null,
  ]);
  const resources: Resource[] = (session.resources ?? []).filter((r: Resource) => !student || r.published !== false);
  const state = attendanceState(session, undefined, settings);
  const upcoming = session.status === "SCHEDULED" && new Date(session.startsAt) > new Date();
  const live = session.status === "SCHEDULED" && (state === "ON_TIME" || state === "LATE");
  const starts = new Date(session.startsAt).toISOString(), ends = new Date(session.endsAt).toISOString();

  return (
    <div className="module-page session-page">
      <header className={`module-hero${session.status === "CANCELLED" ? " cancelled" : ""}`}>
        <div className="dash-glow" aria-hidden="true" />
        <div className="module-hero-main">
          <Link className="back-link" href="/calendar"><ChevronLeft aria-hidden="true" />Sessions</Link>
          <div className="module-hero-title">
            <span className="hero-date" aria-hidden="true"><strong>{format(new Date(session.startsAt), "dd")}</strong><span>{format(new Date(session.startsAt), "MMM")}</span></span>
            <div>
              <span className={`session-status${live ? " live" : ""}`}>{live && <i aria-hidden="true" />}{live ? "In progress" : session.status === "CANCELLED" ? "Cancelled" : session.status === "COMPLETED" || finished ? "Completed" : "Scheduled"}</span>
              <h1>{session.title}</h1>
            </div>
          </div>
          <ul className="dash-chips">
            {session.cohortId?.name && <li><Users aria-hidden="true" />{session.cohortId.name}</li>}
            {session.instructorId?.name && <li><Presentation aria-hidden="true" />{session.instructorId.name}</li>}
            <li><MapPin aria-hidden="true" />{session.location || "Online"}</li>
          </ul>
        </div>
        <div className="dash-actions">
          {manage && session.status !== "CANCELLED" && <Link className={`button ${live ? "" : "secondary"}`} href={`/attendance/${id}`}>{live ? "Take attendance" : "Attendance"}</Link>}
          {manage && (
            <Modal label="Edit" title="Edit session" secondary>
              <ApiForm action={`/api/sessions/${id}`} method="PATCH" submitLabel="Save changes" success="Session updated">
                <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={3} required defaultValue={session.title} /></label>
                <div className="form-row">
                  <label className="field"><span>Starts<b className="req" aria-hidden="true">*</b></span><DateTimeInput name="startsAt" value={starts} required /></label>
                  <label className="field"><span>Ends<b className="req" aria-hidden="true">*</b></span><DateTimeInput name="endsAt" value={ends} required /></label>
                </div>
                <div className="form-row">
                  <label className="field">Module
                    <select name="moduleId" data-empty="null" defaultValue={session.moduleId ? String(session.moduleId._id) : ""}>
                      <option value="">None</option>
                    {modules.map((m: { _id: unknown; name: string }) => <option key={String(m._id)} value={String(m._id)}>{m.name}</option>)}
                    </select>
                  </label>
                  <label className="field">Location<input name="location" data-empty="null" defaultValue={session.location} /></label>
                </div>
                <label className="field">Description<textarea name="description" data-empty="null" rows={2} defaultValue={session.description} /></label>
                <label className="field">Preparation<textarea name="preparation" data-empty="null" rows={2} defaultValue={session.preparation} /></label>
              </ApiForm>
            </Modal>
          )}
          {manage && session.status === "SCHEDULED" && (
            <ActionButton action={`/api/sessions/${id}`} method="PATCH" body={{ status: "CANCELLED" }} label="Cancel session" className="button danger" confirm="Cancel this session? Students in the cohort will be notified." success="Session cancelled" />
          )}
          {manage && session.status === "CANCELLED" && (
            <ActionButton action={`/api/sessions/${id}`} method="PATCH" body={{ status: "SCHEDULED" }} label="Restore session" success="Session restored" />
          )}
          {manage && (
            <ActionButton action={`/api/sessions/${id}`} method="DELETE" label="Delete session" className="button secondary danger" confirm={`Delete "${session.title}" with its attendance, feedback and discussion? This cannot be undone. To keep the records, cancel the session instead.`} success="Session deleted" redirectTo="/calendar" />
          )}
        </div>
      </header>
      <div className="detail-grid">
        <div className="stack">
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><Info aria-hidden="true" /></span>Details</h2></div>
            <dl className="info-tiles">
              <div><span><CalendarClock aria-hidden="true" /></span><dt>When</dt><dd><LocalTime value={starts} /> – <LocalTime value={ends} date={false} /></dd></div>
              <div><span><MapPin aria-hidden="true" /></span><dt>Where</dt><dd>{session.location || "Online"}</dd></div>
              <div><span><BookOpen aria-hidden="true" /></span><dt>Module</dt><dd>{session.moduleId ? <Link className="row-link" href={`/curriculum/${session.moduleId._id}`}>{session.moduleId.name}</Link> : "—"}</dd></div>
              {student && <div className={mine ? `att-${mine.status.toLowerCase()}` : undefined}><span><UserCheck aria-hidden="true" /></span><dt>Your attendance</dt><dd style={{ textTransform: "capitalize" }}>{mine ? mine.status.toLowerCase() : state === "CLOSED" ? "not recorded" : "not yet"}</dd></div>}
            </dl>
            {session.description && <p className="prose" style={{ marginBottom: 0 }}>{session.description}</p>}
          </section>
          {session.preparation && <section className="panel"><div className="panel-head"><h2><span className="head-icon"><ClipboardList aria-hidden="true" /></span>Before you come</h2></div><p className="prose" style={{ marginTop: 0 }}>{session.preparation}</p></section>}
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><MessagesSquare aria-hidden="true" /></span>Discussion</h2><span className="metric-note">Visible to everyone in the cohort</span></div>
            <Discussion targetType="SESSION" targetId={id} threads={threads} canModerate={!student} />
          </section>
        </div>
        <div className="stack">
          {myAnswer?.open && <SessionFeedbackCard sessionId={id} title="this class" rating={myAnswer.rating} note={myAnswer.note} />}
          {landed && (
            <section className="panel" aria-labelledby="landed">
              <div className="panel-head"><h2 id="landed"><span className="head-icon"><Smile aria-hidden="true" /></span>How it landed</h2>{didNotLand(landed.totals) ? <span className="pill amber">Did not land</span> : <span className="metric-note">{landed.totals.total} of {Math.max(landed.attended, landed.totals.total)} answered</span>}</div>
              {landed.totals.total === 0
                ? <p className="metric-note" style={{ margin: 0 }}>No answers yet. Students who attended are asked on their home page for three days after the class.</p>
                : (
                  <>
                    <ul className="bar-list">
                      {ANSWERS.map(a => {
                        const n = landed.totals[a.rating === 3 ? "clear" : a.rating === 2 ? "partly" : "lost"];
                        return <li key={a.rating}><span>{a.staff}</span><span className="track" role="img" aria-label={`${n} of ${landed.totals.total}`}><i style={{ width: `${(n / landed.totals.total) * 100}%` }} /></span><b>{n}</b></li>;
                      })}
                    </ul>
                    {didNotLand(landed.totals) && <p className="metric-note" style={{ margin: "10px 0 0" }}>{landed.totals.lost} of {landed.totals.total} who answered could not follow. {landed.totals.total} of {Math.max(landed.attended, landed.totals.total)} answered.</p>}
                    {landed.notes.length > 0 && <ul className="feedback-notes">{landed.notes.map(n => <li key={n.id}><span className={`pill ${n.rating === 3 ? "" : n.rating === 2 ? "blue" : "amber"}`}>{ANSWERS.find(a => a.rating === n.rating)?.staff}</span><span>{n.note}</span></li>)}</ul>}
                    <p className="metric-note" style={{ margin: "10px 0 0" }}>Answers are anonymous.</p>
                  </>
                )}
            </section>
          )}
          {student && (upcoming || request) && (
            <section className="panel">
              <div className="panel-head"><h2><span className="head-icon"><UserX aria-hidden="true" /></span>Can&apos;t make it?</h2>{request && <span className={`pill ${request.status === "APPROVED" ? "" : request.status === "DECLINED" ? "amber" : "blue"}`}>{request.status === "PENDING" ? "waiting for a decision" : request.status.toLowerCase()}</span>}</div>
              {request && <p className="prose" style={{ margin: "0 0 12px" }}>You wrote: {request.reason}</p>}
              {upcoming ? (
                <ApiForm action="/api/absences" submitLabel={request ? "Send again" : "Ask to be excused"} success="Request sent to your instructor">
                  <input type="hidden" name="sessionId" value={id} />
                  <label className="field"><span>Reason<b className="req" aria-hidden="true">*</b></span><textarea name="reason" rows={3} minLength={5} maxLength={500} required defaultValue={request?.reason} /></label>
                  <p className="metric-note" style={{ margin: 0 }}>An approved absence is recorded as excused and does not lower your attendance.</p>
                </ApiForm>
              ) : <p className="metric-note" style={{ margin: 0 }}>Requests close when the session starts.</p>}
            </section>
          )}
        <section className="panel">
          <div className="panel-head">
            <h2><span className="head-icon"><FolderOpen aria-hidden="true" /></span>Resources{resources.length > 0 && <b className="count">{resources.length}</b>}</h2>
            {manage && (
              <Modal label="Add" title="Add resource" link>
                <ApiForm action={`/api/sessions/${id}/resources`} submitLabel="Add resource" success="Resource added">
                  <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={2} required placeholder="Slides, notes, recording…" /></label>
                  <label className="field">Link <span className="optional">or upload a file below</span><input name="url" type="url" placeholder="https://…" /></label>
                  <FileField name="uploadId" kind="RESOURCE" label="File (PDF, image, text, zip, slides or document)" accept=".pdf,.png,.jpg,.jpeg,.txt,.md,.zip,.pptx,.docx" />
                  <label className="check"><input type="checkbox" name="published" defaultChecked /> Visible to students</label>
                </ApiForm>
              </Modal>
            )}
          </div>
          <div className="problem-list">
            {resources.length === 0 && <div className="empty" style={{ padding: 24 }}>Nothing shared yet.</div>}
            {resources.map(r => (
              <div className="problem" key={String(r._id)}>
                <div className="with-icon">
                  {r.kind === "FILE" ? <FileText aria-hidden="true" /> : <Link2 aria-hidden="true" />}
                  <div>
                    <a className="row-link" href={r.url} target="_blank" rel="noreferrer">{r.title}</a>
                    <span className="metric-note">{r.kind === "FILE" ? "File" : "Link"}{r.published === false ? " · hidden from students" : ""}</span>
                  </div>
                </div>
                {manage && <ActionButton action={`/api/sessions/${id}/resources?resource=${r._id}`} method="DELETE" label="Remove" className="plain-button row-link" confirm={`Remove "${r.title}"?`} success="Resource removed" />}
              </div>
            ))}
          </div>
        </section>
        </div>
      </div>
    </div>
  );
}
