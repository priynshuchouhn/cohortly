import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { BookOpen, CalendarClock, ChevronLeft, ClockAlert, Hourglass, ListChecks, MessagesSquare, Trophy, UserCheck, Users, CalendarPlus } from "lucide-react";
import { ApiForm } from "@/components/api-form";
import { Modal } from "@/components/modal";
import { ActionButton } from "@/components/action-button";
import { Discussion } from "@/components/discussion";
import { DateTimeInput, LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Assignment, Submission, User } from "@/lib/models";
import { StatusPill } from "@/components/status-pill";
import { listThreads } from "@/lib/engage";
import { eligibility, staffCohortIds, submissionWindow } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import { objectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Extension = { studentId: unknown; deadline?: Date; reason?: string };

export default async function AssignmentDetail({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const { id } = await params;
  if (!objectId.safeParse(id).success) notFound();
  await connectDb();
  const assignment = await Assignment.findOne({ _id: id, institutionId: me.institutionId }).populate("moduleId", "name").populate("cohortId", "name").lean();
  const cohorts = await staffCohortIds(me);
  if (!assignment || (cohorts && !cohorts.includes(String(assignment.cohortId?._id)))) notFound();

  const student = me.role === "STUDENT";
  const settings = await getSettings(me.institutionId);
  const [threads, students]: [Awaited<ReturnType<typeof listThreads>>, { _id: unknown; name: string }[]] = await Promise.all([
    listThreads(me, "ASSIGNMENT", id),
    student ? [] : User.find({ institutionId: me.institutionId, cohortId: assignment.cohortId?._id, role: "STUDENT", status: "ACTIVE" }).select("name").sort({ name: 1 }).lean(),
  ]);
  // What this student has already handed in, and whether the module is open to them yet.
  const [mySubmissions, modules]: [{ _id: unknown; problemId: unknown; status: string }[], { _id: unknown; unlocked: boolean }[]] = student
    ? await Promise.all([Submission.find({ assignmentId: id, studentId: me.id }).select("problemId status").lean(), eligibility(me.id, me.institutionId)])
    : [[], []];
  const locked = student && !modules.some(m => m.unlocked && String(m._id) === String(assignment.moduleId?._id));
  const extensions: Extension[] = assignment.extensions ?? [];
  const nameOf = new Map(students.map(s => [String(s._id), s.name]));
  const mine = student ? submissionWindow(assignment, me.id, settings.lateSubmissionDays) : null;
  const myExtension = extensions.find(e => String(e.studentId) === me.id);
  const points = assignment.problems.reduce((n: number, p: { points?: number }) => n + (p.points ?? 0), 0);
  // The banner greys out once the deadline has passed for the whole cohort (a student's own window decides for them).
  const closedForAll = mine ? !mine.open : Boolean(assignment.deadline && new Date(assignment.deadline) < new Date());

  return (
    <div className="module-page assign-page">
      <header className={`module-hero${closedForAll ? " cancelled" : ""}`}>
        <div className="dash-glow" aria-hidden="true" />
        <div className="module-hero-main">
          <Link className="back-link" href="/assignments"><ChevronLeft aria-hidden="true" />Assignments</Link>
          <div className="module-hero-title">
            <span className="module-num" aria-hidden="true"><ListChecks /></span>
            <div>
              <span className="session-status">{mine ? (!mine.open ? "Closed for you" : mine.late ? "Open, counted as late" : "Open") : closedForAll ? "Deadline passed" : "Open"}</span>
              <h1>{assignment.title}</h1>
            </div>
          </div>
          <ul className="dash-chips">
            <li><BookOpen aria-hidden="true" />{assignment.moduleId?.name ?? "No module"}</li>
            {assignment.cohortId?.name && <li><Users aria-hidden="true" />{assignment.cohortId.name}</li>}
            <li><ListChecks aria-hidden="true" />{assignment.problems.length} {assignment.problems.length === 1 ? "problem" : "problems"}</li>
            <li><Trophy aria-hidden="true" />{points} points</li>
          </ul>
        </div>
      </header>
      <div className="detail-grid">
        <section className="panel">
          <div className="panel-head"><h2><span className="head-icon"><MessagesSquare aria-hidden="true" /></span>Discussion</h2><span className="metric-note">Visible to everyone in the cohort</span></div>
          <Discussion targetType="ASSIGNMENT" targetId={id} threads={threads} canModerate={!student} />
        </section>
        <aside className="stack">
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><CalendarClock aria-hidden="true" /></span>Deadline</h2></div>
            <dl className="info-tiles">
              <div><span><CalendarClock aria-hidden="true" /></span><dt>Due</dt><dd>{assignment.deadline ? <LocalTime value={new Date(assignment.deadline).toISOString()} /> : "No deadline"}</dd></div>
              {myExtension?.deadline && <div className="att-present"><span><CalendarPlus aria-hidden="true" /></span><dt>Your deadline, extended</dt><dd><LocalTime value={new Date(myExtension.deadline).toISOString()} /></dd></div>}
              <div><span><ClockAlert aria-hidden="true" /></span><dt>Late work</dt><dd>{settings.lateSubmissionDays ? `Accepted for ${settings.lateSubmissionDays} ${settings.lateSubmissionDays === 1 ? "day" : "days"} after the deadline${settings.latePenaltyPercent ? `, for ${settings.latePenaltyPercent}% fewer points` : ""}` : "Not accepted after the deadline"}</dd></div>
              {mine && <div className={!mine.open ? "att-absent" : mine.late ? "att-late" : "att-present"}><span><UserCheck aria-hidden="true" /></span><dt>For you</dt><dd>{!mine.open ? "Closed" : mine.late ? "Open, counted as late" : "Open"}</dd></div>}
            </dl>
            {assignment.instructions && <p className="prose" style={{ marginBottom: 0 }}>{assignment.instructions}</p>}
          </section>

          {!student && (
            <section className="panel">
              <div className="panel-head"><h2><span className="head-icon"><Hourglass aria-hidden="true" /></span>Extensions{extensions.length > 0 && <b className="count">{extensions.length}</b>}</h2></div>
              {extensions.length === 0 && <p className="prose" style={{ margin: "0 0 14px" }}>No one has an extension. Give a student their own deadline below.</p>}
              <div className="problem-list" style={{ marginBottom: extensions.length ? 14 : 0 }}>
                {extensions.map(e => (
                  <div className="problem" key={String(e.studentId)}>
                    <div><strong>{nameOf.get(String(e.studentId)) ?? "Former student"}</strong><span className="metric-note">{e.deadline && <LocalTime value={new Date(e.deadline).toISOString()} />}{e.reason ? ` · ${e.reason}` : ""}</span></div>
                    <ActionButton action={`/api/assignments/${id}/extensions`} body={{ studentId: String(e.studentId), deadline: null }} label="Remove" className="plain-button row-link" confirm="Remove this student's extension?" success="Extension removed" />
                  </div>
                ))}
              </div>
              {students.length > 0 && (
                <ApiForm action={`/api/assignments/${id}/extensions`} submitLabel="Give extension" success="Extension saved">
                  <label className="field"><span>Student<b className="req" aria-hidden="true">*</b></span><select name="studentId" required defaultValue=""><option value="" disabled>Choose…</option>{students.map(s => <option key={String(s._id)} value={String(s._id)}>{s.name}</option>)}</select></label>
                  <label className="field"><span>New deadline<b className="req" aria-hidden="true">*</b></span><DateTimeInput name="deadline" required /></label>
                  <label className="field">Reason <input name="reason" maxLength={300} /></label>
                </ApiForm>
              )}
            </section>
          )}

          <section className="panel" style={student ? { order: -1 } : undefined}>
            <div className="panel-head"><h2><span className="head-icon"><ListChecks aria-hidden="true" /></span>Problems<b className="count">{assignment.problems.length}</b></h2></div>
            {locked && <p className="notice" style={{ margin: "0 0 12px" }}>Locked. Finish the module before this one in Curriculum to open it.</p>}
            <div className="problem-list">
              {assignment.problems.map((p: { _id: unknown; title?: string; url?: string; difficulty?: string; points?: number; hints?: string[]; tags?: string[] }) => (
                <div className={`problem diff-${(p.difficulty ?? "easy").toLowerCase()}`} key={String(p._id)}>
                  <div><strong>{p.url ? <a className="row-link" href={p.url} target="_blank" rel="noreferrer">{p.title}</a> : p.title}</strong><span className="metric-note">{p.difficulty?.toLowerCase()} · {p.points ?? 0} points{p.hints?.length ? ` · ${p.hints.length} ${p.hints.length === 1 ? "hint" : "hints"}` : ""}</span>{p.tags?.length ? <div>{p.tags.map(t => <span className="tag" key={t}>{t}</span>)}</div> : null}</div>
                  {student && (() => {
                    const done = mySubmissions.find(s => String(s.problemId) === String(p._id));
                    if (done) return <Link href={`/submissions/${done._id}`}><StatusPill status={done.status} /></Link>;
                    if (locked || !mine?.open) return <span className="pill grey">{locked ? "Locked" : "Deadline passed"}</span>;
                    return <Link className="button small" href={`/submissions/new?assignment=${id}&problem=${p._id}`}>Submit solution</Link>;
                  })()}
                  {!student && (
                    <Modal label="Hints and tags" title={`Hints and tags: ${p.title}`} link>
                      <ApiForm action={`/api/assignments/${id}/hints`} method="PUT" submitLabel="Save" success="Saved">
                        <input type="hidden" name="problemId" value={String(p._id)} />
                        <label className="field">Pattern tags <span className="optional">one per line, up to 5</span><textarea name="tags" rows={2} data-lines="" defaultValue={p.tags?.join("\n")} placeholder={"two pointers\nhashing"} /></label>
                        <label className="field">Hints <span className="optional">one per line, gentlest first, up to 3</span><textarea name="hints" rows={4} data-lines="" defaultValue={p.hints?.join("\n")} placeholder={"What do you need to look up quickly?\nA hash map can remember what you have seen.\nStore each value's index, then look for target minus the current value."} /></label>
                        <p className="metric-note" style={{ margin: 0 }}>Students reveal hints one at a time, and you can see how many each student used.</p>
                      </ApiForm>
                    </Modal>
                  )}
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
