import Link from "next/link";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { ApiForm } from "@/components/api-form";
import { SolutionFields } from "@/components/solution-fields";
import { ActionButton } from "@/components/action-button";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { PeerReview, Submission, User } from "@/lib/models";
import { problemSlug } from "@/lib/leetcode";
import { REVIEWABLE, submissionScope } from "@/lib/services";
import { objectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Evaluation = { marks?: number; comments?: string; evaluatedAt?: Date; evaluatorId?: { name?: string } };
type Version = { _id: unknown; code?: string; explanation?: string; leetcodeUrl?: string; audioUrl?: string; submittedAt: Date; evaluation?: Evaluation };
type Review = { _id: unknown; status: string; rating?: number; comments?: string; reviewerId?: { _id: unknown; name?: string } };

const stamp = (d: Date) => format(new Date(d), "d MMM yyyy, h:mm a");

function Feedback({ evaluation, heading }: { evaluation: Evaluation; heading: string }) {
  return (
    <div className="feedback">
      <strong>{heading} · {evaluation.marks}/100</strong>
      {evaluation.comments}
      <div className="metric-note" style={{ marginTop: 6 }}>
        {evaluation.evaluatorId?.name ? `${evaluation.evaluatorId.name} · ` : ""}{evaluation.evaluatedAt ? stamp(evaluation.evaluatedAt) : ""}
      </div>
    </div>
  );
}

export default async function SubmissionDetail({ params }: { params: Promise<{ id: string }> }) {
  const me = (await currentUser())!;
  const { id } = await params;
  if (!objectId.safeParse(id).success) notFound();
  await connectDb();
  const student = me.role === "STUDENT";
  // A student may also open a classmate's submission when they have been assigned to review it.
  const myReview = student ? await PeerReview.findOne({ submissionId: id, reviewerId: me.id }).lean() : null;
  const item = await Submission.findOne(myReview ? { _id: id, institutionId: me.institutionId } : { _id: id, ...(await submissionScope(me)) })
    .populate("studentId", "name email")
    .populate("assignmentId", "title problems deadline audioRequired")
    .populate("evaluation.evaluatorId", "name")
    .populate("versions.evaluation.evaluatorId", "name")
    .populate({ path: "similarityFlags.otherSubmissionId", model: "Submission", select: "studentId", populate: { path: "studentId", select: "name" } })
    .lean();
  if (!item) notFound();

  const reviewing = Boolean(myReview);
  const reviews: Review[] = reviewing ? [] : await PeerReview.find({ submissionId: id }).populate("reviewerId", "name").sort({ createdAt: 1 }).lean();
  const author = student || reviewing ? null : await User.findById(item.studentId._id).select("leetcodeUsername leetcode").lean();

  const problem = item.assignmentId?.problems?.find((p: { _id: unknown }) => String(p._id) === String(item.problemId));
  // Reviewers see only the latest version; history and instructor feedback stay with the author.
  const versions: Version[] = reviewing ? item.versions.slice(-1) : [...item.versions].reverse();
  const total: number = item.versions.length;
  const status: string = item.status;
  const deadlinePassed = Boolean(item.assignmentId?.deadline && new Date(item.assignmentId.deadline) < new Date());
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
        action={<Link className="button secondary" href="/submissions">Back to list</Link>}
      />
      <div className="detail-grid">
        <div className="stack">
          {versions.map((v, i) => (
            <section className="panel" key={String(v._id)}>
              <div className="panel-head">
                <h2>Version {total - i}{i === 0 ? " · latest" : ""}</h2>
                <span className="metric-note">{stamp(v.submittedAt)}</span>
              </div>
              <pre className="code">{v.code}</pre>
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
                <label className="field">Overall
                  <select name="rating" data-number="" required defaultValue="">
                    <option value="" disabled>Choose…</option>
                    <option value="5">5 · excellent</option><option value="4">4 · good</option><option value="3">3 · works, could be clearer</option><option value="2">2 · has problems</option><option value="1">1 · does not solve it</option>
                  </select>
                </label>
                <label className="field">Feedback<textarea name="comments" rows={6} minLength={10} required /></label>
              </ApiForm>
            </section>
          )}
          {reviewing && myReview.status === "DONE" && (
            <section className="panel"><div className="panel-head"><h2>Your review</h2><span className="stars">{"★".repeat(myReview.rating ?? 0)}</span></div><p className="prose" style={{ marginTop: 0 }}>{myReview.comments}</p></section>
          )}

          {!reviewing && <section className="panel">
            <div className="panel-head">
              <h2>Status</h2>
              <span className={`pill ${status === "APPROVED" ? "" : status === "CHANGES_REQUESTED" || status === "REJECTED" ? "amber" : "blue"}`}>{status.toLowerCase().replaceAll("_", " ")}</span>
            </div>
            <p className="meta"><span>{item.language}</span><span>{versions.length} {versions.length === 1 ? "version" : "versions"}</span>{problem?.difficulty && <span>{problem.difficulty.toLowerCase()}</span>}</p>
            {item.evaluation?.evaluatedAt ? <Feedback evaluation={item.evaluation} heading="Reviewer feedback" /> : <p className="prose" style={{ marginTop: 0 }}>{status === "AWAITING_PEER_REVIEW" ? "Waiting for a classmate's review." : "Waiting for a reviewer."}</p>}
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
              <div className="panel-head"><h2>Evaluate</h2></div>
              <ApiForm action={`/api/submissions/${id}/evaluate`} submitLabel="Save evaluation" success="Evaluation saved" redirectTo="/submissions">
                <label className="field">Decision
                  <select name="status" required defaultValue="">
                    <option value="" disabled>Choose…</option>
                    <option value="APPROVED">Approve</option>
                    <option value="CHANGES_REQUESTED">Request changes</option>
                    <option value="REJECTED">Reject</option>
                  </select>
                </label>
                <label className="field">Marks out of 100<input name="marks" type="number" min={0} max={100} step={1} required /></label>
                <label className="field">Comments for the student<textarea name="comments" rows={5} minLength={2} required /></label>
              </ApiForm>
            </section>
          )}

          {canResubmit && (
            <section className="panel">
              <div className="panel-head"><h2>Submit a new version</h2></div>
              <ApiForm action="/api/submissions" submitLabel="Submit new version" success="New version submitted for review">
                <SolutionFields assignmentId={String(item.assignmentId._id)} problemId={String(item.problemId)} language={item.language} audioRequired={item.assignmentId.audioRequired} />
              </ApiForm>
            </section>
          )}
          {student && !reviewing && status !== "APPROVED" && deadlinePassed && <section className="panel"><p className="prose" style={{ marginTop: 0 }}>The deadline has passed, so new versions are closed.</p></section>}
        </aside>
      </div>
    </>
  );
}
