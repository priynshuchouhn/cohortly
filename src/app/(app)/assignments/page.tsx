import { redirect } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowRight, BookOpen, CircleCheck, ClipboardCheck, Hourglass, ListChecks, LockKeyhole, Mic, Users, UsersRound } from "lucide-react";
import { listCourses } from "@/lib/courses";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { AssignmentUpload } from "@/components/assignment-upload";
import { ProblemsInput } from "@/components/problems-input";
import { DateTimeInput } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Assignment, Cohort, Module, Submission } from "@/lib/models";
import { eligibility, staffCohortIds, submissionScope, submissionWindow } from "@/lib/services";
import { getSettings } from "@/lib/settings";

import { StatusPill } from "@/components/status-pill";
export const dynamic = "force-dynamic";

type Problem = { _id: unknown; title?: string; url?: string; difficulty?: string; points?: number };
type Option = { _id: unknown; name: string };
type Row = { _id: unknown; title: string; extensions?: { studentId: unknown; deadline?: Date }[]; deadline?: Date; instructions?: string; audioRequired?: boolean; peerReview?: boolean; problems: Problem[]; moduleId?: { _id: unknown; name?: string }; cohortId?: { name?: string } };
type Mine = { _id: unknown; assignmentId: unknown; problemId: unknown; status: string };


export default async function Assignments() {
  const me = await currentUser();
  if (!me) redirect("/login");
  const student = me.role === "STUDENT";
  await connectDb();
  const cohortIds = await staffCohortIds(me);
  const query: Record<string, unknown> = { institutionId: me.institutionId };
  if (cohortIds) query.cohortId = { $in: cohortIds };
  const institution = { institutionId: me.institutionId };
  const [cohortOptions, moduleOptions]: [Option[], Option[]] = student ? [[], []] : await Promise.all([
    Cohort.find(cohortIds ? { ...institution, _id: { $in: cohortIds } } : institution).select("name").sort({ name: 1 }).lean(),
    listCourses(me.institutionId).then(async courses => (await Module.find(institution).select("name courseId").sort({ courseId: 1, order: 1 }).lean()).map((m: { _id: unknown; name: string; courseId?: unknown }) => ({ _id: m._id, name: courses.length > 1 ? `${m.name} (${courses.find(c => String(c._id) === String(m.courseId))?.name ?? "course"})` : m.name }))),
  ]);
  const [assignmentsAll, submissions, modules] = await Promise.all([
    Assignment.find(query).populate("moduleId", "name").populate("cohortId", "name").sort({ deadline: 1 }).lean() as Promise<Row[]>,
    Submission.find(await submissionScope(me)).select("assignmentId problemId status").lean() as Promise<Mine[]>,
    student ? eligibility(me.id, me.institutionId) : [],
  ]);
  const unlocked = new Set(modules.filter((m: { unlocked: boolean }) => m.unlocked).map((m: { _id: unknown }) => String(m._id)));
  // Students see work for the modules open to them and for the next locked one only.
  const nextLocked = modules.find((m: { unlocked: boolean }) => !m.unlocked) as { _id: unknown } | undefined;
  const visible = student ? assignmentsAll.filter(a => !a.moduleId?._id || unlocked.has(String(a.moduleId._id)) || String(a.moduleId._id) === String(nextLocked?._id)) : assignmentsAll;
  const assignments = visible;
  const now = new Date();
  const settings = await getSettings(me.institutionId);
  const openCount = assignments.filter(a => { const w = student ? submissionWindow(a, me.id, settings.lateSubmissionDays) : null; return w ? w.open : !(a.deadline && new Date(a.deadline) < now); }).length;
  const problemCount = assignments.reduce((n, a) => n + a.problems.length, 0);
  const approvedCount = submissions.filter(s => s.status === "APPROVED").length;
  const waitingCount = submissions.filter(s => !["APPROVED", "CHANGES_REQUESTED", "REJECTED"].includes(s.status)).length;

  return (
    <>
      <PageHeader
        title="Assignments"
        subtitle={student ? "Problems your instructor has set. Submit a solution for each one." : "Work you have set, and how much has come in"}
        action={!student ? (
          <div className="actions">
          {cohortOptions.length > 0 && moduleOptions.length > 0 && (
            <Modal label="Upload CSV" title="Upload assignments" secondary><AssignmentUpload cohorts={cohortOptions.map(c => ({ id: String(c._id), name: c.name }))} /></Modal>
          )}
          <Modal label="New assignment" title="New assignment">
            {cohortOptions.length === 0 || moduleOptions.length === 0 ? (
              <p className="prose" style={{ marginTop: 0 }}>An assignment needs a cohort and a curriculum module. Create those first.</p>
            ) : (
              <ApiForm action="/api/assignments" submitLabel="Set assignment" success="Assignment set">
                <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={3} required /></label>
                <div className="form-row">
                  <label className="field"><span>Cohort<b className="req" aria-hidden="true">*</b></span><select name="cohortId" required>{cohortOptions.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}</select></label>
                  <label className="field"><span>Module<b className="req" aria-hidden="true">*</b></span><select name="moduleId" required>{moduleOptions.map(m => <option key={String(m._id)} value={String(m._id)}>{m.name}</option>)}</select></label>
                </div>
                <label className="field">Deadline <DateTimeInput name="deadline" /></label>
                <label className="field">Instructions <textarea name="instructions" rows={2} /></label>
                <ProblemsInput name="problems" />
                <label className="check"><input type="checkbox" name="peerReview" /> A classmate reviews each solution first</label>
                <label className="check"><input type="checkbox" name="audioRequired" /> Require a spoken explanation</label>
              </ApiForm>
            )}
          </Modal>
          </div>
        ) : undefined}
      />
      {assignments.length === 0 && <div className="panel empty"><h2>No assignments yet</h2><p>{student ? "When your instructor sets work, it will appear here." : "Use New assignment to set problems for a cohort."}</p></div>}
      {assignments.length > 0 && (
        <ul className="stat-strip" aria-label="Summary">
          <li><span><ListChecks aria-hidden="true" /></span><strong>{assignments.length}</strong>{assignments.length === 1 ? "assignment" : "assignments"} · {openCount} open</li>
          <li><span><CircleCheck aria-hidden="true" /></span><strong>{approvedCount}</strong>{student ? `of ${problemCount} problems approved` : "solutions approved"}</li>
          <li><span><Hourglass aria-hidden="true" /></span><strong>{waitingCount}</strong>waiting for review</li>
          <li><span><ClipboardCheck aria-hidden="true" /></span><strong>{student ? Math.max(0, problemCount - submissions.length) : submissions.length}</strong>{student ? "problems not started" : "solutions submitted"}</li>
        </ul>
      )}
      <div className="card-grid">
        {assignments.map(a => {
          // Students are judged against their own deadline, including any extension and the late window.
          const mineWindow = student ? submissionWindow(a, me.id, settings.lateSubmissionDays) : null;
          const due = mineWindow ? mineWindow.deadline : a.deadline ? new Date(a.deadline) : null;
          const closed = mineWindow ? !mineWindow.open : Boolean(due && due < now);
          const extended = Boolean(student && a.extensions?.some(e => String(e.studentId) === me.id));
          const locked = student && !unlocked.has(String(a.moduleId?._id));
          const sent = submissions.filter(s => String(s.assignmentId) === String(a._id));
          const approved = sent.filter(s => s.status === "APPROVED").length;
          const done = student && a.problems.length > 0 && approved >= a.problems.length;
          const state = done ? "complete" : locked || closed ? "locked" : "active";
          return (
            <article className={`panel module-card assign-card ${state}`} key={String(a._id)}>
              <div className="panel-head">
                <h2><Link href={`/assignments/${a._id}`}>{a.title}</Link></h2>
                <span className="actions">
                {!student && (
                  <Modal label="Edit" title={`Edit ${a.title}`} link>
                    <ApiForm action={`/api/assignments/${a._id}`} method="PATCH" submitLabel="Save changes" success="Assignment updated">
                      <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={3} required defaultValue={a.title} /></label>
                      <label className="field">Deadline <span className="optional">clear to remove</span><DateTimeInput name="deadline" value={a.deadline ? new Date(a.deadline).toISOString() : undefined} clearable /></label>
                      <label className="field">Instructions<textarea name="instructions" rows={2} defaultValue={a.instructions} /></label>
                      <ProblemsInput name="addProblems" minimum={0} />
                      <label className="check"><input type="checkbox" name="peerReview" defaultChecked={a.peerReview} /> A classmate reviews each solution first</label>
                      <label className="check"><input type="checkbox" name="audioRequired" defaultChecked={a.audioRequired} /> Require a spoken explanation</label>
                    </ApiForm>
                  </Modal>
                )}
                <span className={`pill ${closed ? "grey" : mineWindow?.late ? "amber" : ""}`}>{due ? `${closed ? "Closed" : mineWindow?.late ? "Late until" : "Due"} ${format(mineWindow?.late && !closed ? new Date(due.getTime() + settings.lateSubmissionDays * 86_400_000) : due, "d MMM, h:mm a")}` : "No deadline"}</span>
                {extended && <span className="pill blue">extended</span>}
                </span>
              </div>
              <p className="meta assign-meta"><span><BookOpen aria-hidden="true" />{a.moduleId?.name ?? "No module"}</span>{!student && <span><Users aria-hidden="true" />{a.cohortId?.name}</span>}<span><ListChecks aria-hidden="true" />{a.problems.length} {a.problems.length === 1 ? "problem" : "problems"}</span>{a.peerReview && <span><UsersRound aria-hidden="true" />peer reviewed</span>}{a.audioRequired && <span><Mic aria-hidden="true" />spoken explanation required</span>}</p>
              {a.instructions && <p className="prose">{a.instructions}</p>}
              {locked && <p className="notice" style={{ margin: "10px 0 0" }}><LockKeyhole aria-hidden="true" />Locked. Finish the module before this one in Curriculum to open it.</p>}
              {a.problems.length > 0 && (
                <div className="progress-row assign-progress">
                  <div className="progress-meta"><span>{student ? "Approved" : "Submitted"}</span><strong>{student ? `${approved} of ${a.problems.length}` : `${sent.length} in · ${approved} approved`}</strong></div>
                  {student && <div className="track"><span style={{ width: `${Math.min(100, (approved / a.problems.length) * 100)}%` }} /></div>}
                </div>
              )}
              <div className="problem-list" style={{ marginTop: 14 }}>
                {a.problems.map(p => {
                  const forProblem = submissions.filter(s => String(s.assignmentId) === String(a._id) && String(s.problemId) === String(p._id));
                  const mine = student ? forProblem[0] : undefined;
                  return (
                    <div className={`problem diff-${(p.difficulty ?? "easy").toLowerCase()}`} key={String(p._id)}>
                      <div>
                        <strong>{p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="row-link">{p.title}</a> : p.title}</strong>
                        <span className="metric-note">{p.difficulty?.toLowerCase()} · {p.points ?? 0} points</span>
                      </div>
                      {student ? (
                        mine ? (
                          <Link href={`/submissions/${mine._id}`}><StatusPill status={mine.status} /></Link>
                        ) : locked || closed ? (
                          <span className="pill grey">{locked ? "Locked" : "Deadline passed"}</span>
                        ) : (
                          <Link className="button small" href={`/submissions/new?assignment=${a._id}&problem=${p._id}`}>Submit solution</Link>
                        )
                      ) : (
                        <span className="metric-note">
                          {forProblem.length} submitted · {forProblem.filter(s => s.status === "APPROVED").length} approved
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="module-open"><Link className="link assign-more" href={`/assignments/${a._id}`}>{student ? "Questions and discussion" : "Discussion and extensions"}<ArrowRight aria-hidden="true" /></Link></p>
            </article>
          );
        })}
      </div>
    </>
  );
}
