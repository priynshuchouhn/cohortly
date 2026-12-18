import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { ApiForm } from "@/components/api-form";
import { SolutionFields, type ProblemKind } from "@/components/solution-fields";
import { ActionButton } from "@/components/action-button";
import { CodeReview } from "@/components/code-review";
import { Celebrate } from "@/components/celebrate";
import { getSettings } from "@/lib/settings";
import { rubricFor } from "@/lib/courses";
import { effortFor, span } from "@/lib/behaviour";
import { Modal } from "@/components/modal";
import { MistakeForm } from "@/components/mistake-form";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { PeerReview, Submission, User } from "@/lib/models";
import { problemSlug } from "@/lib/leetcode";
import { REVIEWABLE, submissionScope, submissionWindow } from "@/lib/services";
import { objectId } from "@/lib/validation";

import { StatusPill } from "@/components/status-pill";
export const dynamic = "force-dynamic";

type Evaluation = { marks?: number; rubric?: { key: string; label: string; score: number; max: number }[]; comments?: string; evaluatedAt?: Date; evaluatorId?: { name?: string } };
type Version = { _id: unknown; confidence?: string; link?: string; code?: string; explanation?: string; leetcodeUrl?: string; audioUrl?: string; submittedAt: Date; evaluation?: Evaluation; comments?: { _id: unknown; line: number; text: string; authorId?: { name?: string } }[] };
type Review = { _id: unknown; status: string; rating?: number; comments?: string; reviewerId?: { _id: unknown; name?: string } };

const stamp = (d: Date) => format(new Date(d), "d MMM yyyy, h:mm a");

function Feedback({ evaluation, heading }: { evaluation: Evaluation; heading: string }) {
  return (
    <div className="feedback">
      <strong>{heading} · {evaluation.marks}/100</strong>
      {evaluation.rubric?.length ? <div className="rubric-scores">{evaluation.rubric.map(c => <span key={c.key}>{c.label} <b>{c.score}/{c.max}</b></span>)}</div> : null}
      {evaluation.comments}
      <div className="metric-note" style={{ marginTop: 6 }}>
        {evaluation.evaluatorId?.name ? `${evaluation.evaluatorId.name} · ` : ""}{evaluation.evaluatedAt ? stamp(evaluation.evaluatedAt) : ""}
      </div>
    </div>
  );
}

export default async function SubmissionDetail({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const { id } = await params;
  if (!objectId.safeParse(id).success) notFound();
  await connectDb();
  const student = me.role === "STUDENT";
  // A student may also open a classmate's submission when they have been assigned to review it.
  const myReview = student ? await PeerReview.findOne({ submissionId: id, reviewerId: me.id }).lean() : null;
  const item = await Submission.findOne(myReview ? { _id: id, institutionId: me.institutionId } : { _id: id, ...(await submissionScope(me)) })
    .populate("studentId", "name email")
    .populate("assignmentId", "title problems deadline extensions audioRequired")
    .populate("versions.comments.authorId", "name")
    .populate("evaluation.evaluatorId", "name")
    .populate("versions.evaluation.evaluatorId", "name")
    .populate({ path: "similarityFlags.otherSubmissionId", model: "Submission", select: "studentId", populate: { path: "studentId", select: "name" } })
    .lean();
  if (!item) notFound();

  const reviewing = Boolean(myReview);
  const reviews: Review[] = reviewing ? [] : await PeerReview.find({ submissionId: id }).populate("reviewerId", "name").sort({ createdAt: 1 }).lean();
  const author = student || reviewing ? null : await User.findById(item.studentId._id).select("leetcodeUsername leetcode").lean();

  const problem = item.assignmentId?.problems?.find((p: { _id: unknown }) => String(p._id) === String(item.problemId));
  const kind: ProblemKind = problem?.kind ?? "CODE";
  // Reviewers see only the latest version; history and instructor feedback stay with the author.
  const versions: Version[] = reviewing ? item.versions.slice(-1) : [...item.versions].reverse();
  const total: number = item.versions.length;
  const status: string = item.status;
  const settings = await getSettings(me.institutionId);
  const rubric = await rubricFor(me.institutionId, item.cohortId);
  const mine = student && String(item.studentId._id) === me.id;
  const effort = !student && !reviewing ? await effortFor(item.studentId._id, item.assignmentId?._id, item.problemId, item.versions ?? []) : null;
  const window = submissionWindow(item.assignmentId ?? {}, String(item.studentId._id), settings.lateSubmissionDays);
  const deadlinePassed = !window.open;
  const evaluated = ["APPROVED", "CHANGES_REQUESTED", "REJECTED"].includes(status);
  const canEvaluate = !student && REVIEWABLE.includes(status);
  const canResubmit = student && !reviewing && status !== "APPROVED" && !deadlinePassed;
  const slug = problemSlug(problem?.url);
  const onLeetcode = author?.leetcode?.syncedAt && slug ? Boolean(author.leetcode.recentSlugs?.includes(slug)) : null;
  const flags: { score: number; otherSubmissionId?: { _id: unknown; studentId?: { name?: string } } }[] = student ? [] : item.similarityFlags ?? [];

  return (
    <>
      <PageHeader
        title={problem?.title ?? "Submission"}
        subtitle={`${item.assignmentId?.title ?? "Assignment"}${reviewing ? " · peer review" : student ? "" : ` · ${item.studentId?.name}`}`}
        back={{ href: "/submissions", label: student ? "My submissions" : "Review queue" }}
      />
      {student && !reviewing && status === "APPROVED" && <Celebrate scope={`approved:${me.id}`} achievements={[{ key: id, message: `Approved: ${problem?.title ?? "your solution"}` }]} seedFirst={false} />}
      <div className="detail-grid">
        <div className="stack">
          {versions.map((v, i) => (
            <section className="panel" key={String(v._id)}>
              <div className="panel-head">
                <h2>Attempt {total - i}{i === 0 && total > 1 ? " (latest)" : ""}</h2>
                <span className="metric-note">{stamp(v.submittedAt)}</span>
              </div>
              {kind === "LINK" && <p className="work-link"><a className="link" href={v.link} target="_blank" rel="noreferrer">{v.link}</a><span className="metric-note">Opens in a new tab.</span></p>}
              {kind === "TEXT" && <p className="prose answer">{v.code}</p>}
              {kind === "CODE" && <CodeReview submissionId={id} versionId={String(v._id)} code={v.code ?? ""} canComment={!student && !reviewing}
                comments={reviewing ? [] : (v.comments ?? []).map(c => ({ id: String(c._id), line: c.line, text: c.text, author: c.authorId?.name ?? "Reviewer" }))} />}
              {kind === "CODE" && !student && !reviewing && i === 0 && <p className="metric-note" style={{ margin: "8px 0 0" }}>Click a line number to comment on that line.</p>}
              {v.confidence && <p className="metric-note" style={{ margin: "8px 0 0" }}>Student said: <b>{{ GUESSED: "guessing", UNSURE: "not sure", SURE: "sure this is right" }[v.confidence]}</b></p>}
              {v.explanation && <p className="prose">{v.explanation}</p>}
              {v.audioUrl && !reviewing && <p><audio className="player" controls preload="none" src={v.audioUrl} aria-label="Spoken explanation" /></p>}
              {v.leetcodeUrl && <p><a className="link" href={v.leetcodeUrl} target="_blank" rel="noreferrer">LeetCode submission</a></p>}
              {v.evaluation?.evaluatedAt && <div style={{ marginTop: 14 }}><Feedback evaluation={v.evaluation} heading="Feedback on this version" /></div>}
            </section>
          ))}
        </div>
        <aside className="stack">
          {reviewing && myReview.status === "PENDING" && (
            <section className="panel">
              <div className="panel-head"><h2>Your review</h2></div>
              <p className="prose" style={{ marginTop: 0 }}>Read the solution, then say what works and what you would change. Your classmate sees your comments but not your name.</p>
              <ApiForm action={`/api/peer-reviews/${myReview._id}`} submitLabel="Send review" success="Review sent" redirectTo="/submissions">
                <label className="field"><span>Overall<b className="req" aria-hidden="true">*</b></span><select name="rating" data-number="" required defaultValue="">
                    <option value="" disabled>Choose…</option>
                    <option value="5">5 · excellent</option><option value="4">4 · good</option><option value="3">3 · works, could be clearer</option><option value="2">2 · has problems</option><option value="1">1 · does not solve it</option>
                  </select>
                </label>
                <label className="field"><span>Feedback<b className="req" aria-hidden="true">*</b></span><textarea name="comments" rows={6} minLength={10} required /></label>
              </ApiForm>
            </section>
          )}
          {reviewing && myReview.status === "DONE" && (
            <section className="panel"><div className="panel-head"><h2>Your review</h2><span className="stars">{"★".repeat(myReview.rating ?? 0)}</span></div><p className="prose" style={{ marginTop: 0 }}>{myReview.comments}</p></section>
          )}

          {!reviewing && <section className="panel">
            <div className="panel-head">
              <h2>Status</h2>
              <StatusPill status={status} />
            </div>
            <p className="meta">{item.late && <span className="pill amber">late{settings.latePenaltyPercent ? ` · ${settings.latePenaltyPercent}% fewer points` : ""}</span>}<span>{kind === "CODE" ? item.language : kind === "LINK" ? "project link" : "written answer"}</span><span>{versions.length} {versions.length === 1 ? "version" : "versions"}</span>{problem?.difficulty && <span>{problem.difficulty.toLowerCase()}</span>}</p>
            {item.evaluation?.evaluatedAt ? <Feedback evaluation={item.evaluation} heading="Reviewer feedback" /> : <p className="prose" style={{ marginTop: 0 }}>{status === "AWAITING_PEER_REVIEW" ? "Waiting for a classmate's review." : "Waiting for a reviewer."}</p>}
            {effort && <p className="metric-note" style={{ margin: "0 0 10px" }}>Effort: {effort.attempts} {effort.attempts === 1 ? "attempt" : "attempts"} · {effort.hints ? `${effort.hints} ${effort.hints === 1 ? "hint" : "hints"} used` : "no hints used"}{effort.openToSubmit !== null ? ` · first submitted ${span(effort.openToSubmit)} after opening the problem` : ""}</p>}
            {mine && ["CHANGES_REQUESTED", "REJECTED"].includes(status) && <div style={{ margin: "0 0 10px" }}><Modal label="Note what went wrong" title="Add to your mistake journal" secondary><MistakeForm submissionId={id} /></Modal></div>}
            {onLeetcode !== null && (
              <p className="prose">
                <span className={`pill ${onLeetcode ? "" : "grey"}`}>{onLeetcode ? "accepted on LeetCode" : "not in recent LeetCode accepts"}</span>
                {" "}Based on {author.leetcodeUsername}&apos;s 50 most recent accepted submissions.
              </p>
            )}
          </section>}

          {reviews.length > 0 && (
            <section className="panel">
              <div className="panel-head"><h2>Peer review</h2></div>
              <div className="stack" style={{ gap: 12 }}>
                {reviews.map(r => (
                  <div className="feedback" key={String(r._id)}>
                    <strong>{student ? "A classmate" : r.reviewerId?.name ?? "Reviewer"}{r.status === "DONE" ? <> · <span className="stars">{"★".repeat(r.rating ?? 0)}</span></> : " · pending"}</strong>
                    {r.status === "DONE" ? r.comments : student ? "Their review has not arrived yet." : (
                      <ActionButton action={`/api/peer-reviews/${r._id}`} method="PATCH" label="Assign someone else" className="plain-button row-link" confirm="Hand this review to a different classmate?" success="Review reassigned" />
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {flags.length > 0 && (
            <section className="panel">
              <div className="panel-head"><h2>Similarity</h2><span className="pill amber">check manually</span></div>
              <p className="prose" style={{ marginTop: 0 }}>The structure of this code closely matches other submissions for the same problem. Renaming variables does not change the score. This is a prompt to compare, not proof of copying.</p>
              <div className="problem-list">
                {flags.map(f => (
                  <div className="problem" key={String(f.otherSubmissionId?._id)}>
                    <Link className="row-link" href={`/submissions/${f.otherSubmissionId?._id}`}>{f.otherSubmissionId?.studentId?.name ?? "Another student"}</Link>
                    <strong>{Math.round(f.score * 100)}%</strong>
                  </div>
                ))}
              </div>
            </section>
          )}

          {canEvaluate && (
            <section className="panel">
              <div className="panel-head"><h2>Give feedback</h2></div>
              <ApiForm action={`/api/submissions/${id}/evaluate`} submitLabel="Send feedback" success="Feedback sent to the student" redirectTo="/submissions">
                <label className="field"><span>Decision<b className="req" aria-hidden="true">*</b></span><select name="status" required defaultValue="">
                    <option value="" disabled>Choose…</option>
                    <option value="APPROVED">Approve: the solution is accepted</option>
                    <option value="CHANGES_REQUESTED">Ask for changes: the student resubmits</option>
                    <option value="REJECTED">Do not accept</option>
                  </select>
                </label>
                <fieldset className="rows">
                  <legend>Rubric</legend>
                  {rubric.map(c => (
                    <label className="rubric-row" key={c.key}>{c.label}<span><input name={`rubric.${c.key}`} type="number" min={0} max={c.max} step={1} required aria-label={`${c.label}, out of ${c.max}`} /> / {c.max}</span></label>
                  ))}
                  <p className="metric-note" style={{ margin: 0 }}>The mark out of 100 is worked out from these scores.</p>
                </fieldset>
                <label className="field"><span>Comments for the student<b className="req" aria-hidden="true">*</b></span><textarea name="comments" rows={5} minLength={2} required /></label>
              </ApiForm>
            </section>
          )}

          {!student && !reviewing && evaluated && (
            <section className="panel">
              <div className="panel-head"><h2>Re-evaluate</h2></div>
              <p className="prose" style={{ margin: "0 0 12px" }}>Puts this submission back in the queue. The current decision stays in the history and the change is recorded in the audit log.</p>
              <ActionButton action={`/api/submissions/${id}/reopen`} label="Reopen for evaluation" className="button secondary" confirm="Reopen this submission and withdraw the current decision?" success="Submission reopened" />
            </section>
          )}

          {canResubmit && (
            <section className="panel">
              <div className="panel-head"><h2>Submit a new version</h2></div>
              {window.late && <p className="error" style={{ margin: "0 0 12px" }}>The deadline has passed. A new version will be marked late{settings.latePenaltyPercent ? ` and earn ${settings.latePenaltyPercent}% fewer points` : ""}.</p>}
              <ApiForm action="/api/submissions" submitLabel="Submit new version" success="New version submitted for review">
                <SolutionFields assignmentId={String(item.assignmentId._id)} problemId={String(item.problemId)} language={item.language} audioRequired={item.assignmentId.audioRequired} kind={kind} />
              </ApiForm>
            </section>
          )}
          {student && !reviewing && status !== "APPROVED" && deadlinePassed && <section className="panel"><p className="prose" style={{ marginTop: 0 }}>The deadline has passed, so new versions are closed.</p></section>}
        </aside>
      </div>
    </>
  );
}
