import Link from "next/link";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ProblemsInput } from "@/components/problems-input";
import { DateTimeInput } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Assignment, Cohort, Module, Submission } from "@/lib/models";
import { eligibility, staffCohortIds, submissionScope } from "@/lib/services";

export const dynamic = "force-dynamic";

type Problem = { _id: unknown; title?: string; url?: string; difficulty?: string; points?: number };
type Option = { _id: unknown; name: string };
type Row = { _id: unknown; title: string; deadline?: Date; instructions?: string; audioRequired?: boolean; peerReview?: boolean; problems: Problem[]; moduleId?: { _id: unknown; name?: string }; cohortId?: { name?: string } };
type Mine = { _id: unknown; assignmentId: unknown; problemId: unknown; status: string };

const label = (status: string) => status.toLowerCase().replaceAll("_", " ");
const tone = (status: string) => (status === "APPROVED" ? "" : status === "CHANGES_REQUESTED" || status === "REJECTED" ? "amber" : "blue");

export default async function Assignments() {
  const me = (await currentUser())!;
  const student = me.role === "STUDENT";
  await connectDb();
  const cohortIds = await staffCohortIds(me);
  const query: Record<string, unknown> = { institutionId: me.institutionId };
  if (cohortIds) query.cohortId = { $in: cohortIds };
  const institution = { institutionId: me.institutionId };
  const [cohortOptions, moduleOptions]: [Option[], Option[]] = student ? [[], []] : await Promise.all([
    Cohort.find(cohortIds ? { ...institution, _id: { $in: cohortIds } } : institution).select("name").sort({ name: 1 }).lean(),
    Module.find(institution).select("name").sort({ order: 1 }).lean(),
  ]);
  const [assignments, submissions, modules] = await Promise.all([
    Assignment.find(query).populate("moduleId", "name").populate("cohortId", "name").sort({ deadline: 1 }).lean() as Promise<Row[]>,
    Submission.find(await submissionScope(me)).select("assignmentId problemId status").lean() as Promise<Mine[]>,
    student ? eligibility(me.id, me.institutionId) : [],
  ]);
  const unlocked = new Set(modules.filter((m: { unlocked: boolean }) => m.unlocked).map((m: { _id: unknown }) => String(m._id)));
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Assignments"
        subtitle={student ? "Problems set for your cohort" : "Work set for your cohorts and how much is in"}
        action={!student ? (
          <Modal label="New assignment" title="New assignment">
            {cohortOptions.length === 0 || moduleOptions.length === 0 ? (
              <p className="prose" style={{ marginTop: 0 }}>An assignment needs a cohort and a curriculum module. Create those first.</p>
            ) : (
              <ApiForm action="/api/assignments" submitLabel="Set assignment" success="Assignment set">
                <label className="field">Title<input name="title" minLength={3} required /></label>
                <div className="form-row">
                  <label className="field">Cohort<select name="cohortId" required>{cohortOptions.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}</select></label>
                  <label className="field">Module<select name="moduleId" required>{moduleOptions.map(m => <option key={String(m._id)} value={String(m._id)}>{m.name}</option>)}</select></label>
                </div>
                <label className="field">Deadline <span className="optional">optional</span><DateTimeInput name="deadline" /></label>
                <label className="field">Instructions <span className="optional">optional</span><textarea name="instructions" rows={2} /></label>
                <ProblemsInput name="problems" />
                <label className="check"><input type="checkbox" name="peerReview" /> A classmate reviews each solution first</label>
                <label className="check"><input type="checkbox" name="audioRequired" /> Require a spoken explanation</label>
              </ApiForm>
            )}
          </Modal>
        ) : undefined}
      />
      {assignments.length === 0 && <div className="panel empty">No assignments have been set yet.</div>}
      <div className="stack">
        {assignments.map(a => {
          const closed = Boolean(a.deadline && new Date(a.deadline) < now);
          const locked = student && !unlocked.has(String(a.moduleId?._id));
          return (
            <article className="panel" key={String(a._id)}>
              <div className="panel-head">
                <h2>{a.title}</h2>
                <span className="actions">
                {!student && (
                  <Modal label="Edit" title={`Edit ${a.title}`} link>
                    <ApiForm action={`/api/assignments/${a._id}`} method="PATCH" submitLabel="Save changes" success="Assignment updated">
                      <label className="field">Title<input name="title" minLength={3} required defaultValue={a.title} /></label>
                      <label className="field">Deadline <span className="optional">clear to remove</span><DateTimeInput name="deadline" value={a.deadline ? new Date(a.deadline).toISOString() : undefined} clearable /></label>
                      <label className="field">Instructions<textarea name="instructions" rows={2} defaultValue={a.instructions} /></label>
                      <ProblemsInput name="addProblems" minimum={0} />
                      <label className="check"><input type="checkbox" name="peerReview" defaultChecked={a.peerReview} /> A classmate reviews each solution first</label>
                      <label className="check"><input type="checkbox" name="audioRequired" defaultChecked={a.audioRequired} /> Require a spoken explanation</label>
                    </ApiForm>
                  </Modal>
                )}
                <span className={`pill ${closed ? "grey" : ""}`}>{a.deadline ? `${closed ? "Closed" : "Due"} ${format(new Date(a.deadline), "d MMM, h:mm a")}` : "No deadline"}</span>
                </span>
              </div>
              <p className="meta"><span>{a.moduleId?.name ?? "No module"}</span>{!student && <span>{a.cohortId?.name}</span>}<span>{a.problems.length} {a.problems.length === 1 ? "problem" : "problems"}</span>{a.peerReview && <span>peer reviewed</span>}{a.audioRequired && <span>spoken explanation required</span>}</p>
              {a.instructions && <p className="prose">{a.instructions}</p>}
              {locked && <p className="prose">Locked until you complete the previous module.</p>}
              <div className="problem-list" style={{ marginTop: 14 }}>
                {a.problems.map(p => {
                  const forProblem = submissions.filter(s => String(s.assignmentId) === String(a._id) && String(s.problemId) === String(p._id));
                  const mine = student ? forProblem[0] : undefined;
                  return (
                    <div className="problem" key={String(p._id)}>
                      <div>
                        <strong>{p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="row-link">{p.title}</a> : p.title}</strong>
                        <span className="metric-note">{p.difficulty?.toLowerCase()} · {p.points ?? 0} points</span>
                      </div>
                      {student ? (
                        mine ? (
                          <Link href={`/submissions/${mine._id}`}><span className={`pill ${tone(mine.status)}`}>{label(mine.status)}</span></Link>
                        ) : locked || closed ? (
                          <span className="pill grey">{locked ? "locked" : "missed"}</span>
                        ) : (
                          <Link className="button" href={`/submissions/new?assignment=${a._id}&problem=${p._id}`}>Submit</Link>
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
            </article>
          );
        })}
      </div>
    </>
  );
}
